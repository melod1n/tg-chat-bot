import {Environment} from "../../common/environment.js";
import type {AiTool} from "../tool-types.js";
import type {ToolHandler} from "../tools/types.js";
import {normalizeToolArguments} from "../tools/utils.js";
import {toolsLogger} from "../tools/tool-logger.js";
import {convertJsonSchemaToToolParameters} from "./mcp-json-schema.js";
import {McpClient, type McpToolDefinition} from "./mcp-client.js";
import {parseMcpServerConfigs, type McpServerConfig} from "./mcp-config.js";

const logger = toolsLogger.child("mcp-registry");
const BUILTIN_LOCAL_MCP_SERVER_NAME = "__builtin_local_mcp_server__";

type McpToolBinding = {
    server: McpServerConfig;
    client: McpClient;
    remoteToolName: string;
    localToolName: string;
    tool: AiTool;
};

type McpInitSummary = {
    servers: number;
    loadedServers: number;
    tools: number;
    failedServers: string[];
};

const toolBindings = new Map<string, McpToolBinding>();
const clients = new Map<string, McpClient>();
let loadPromise: Promise<McpInitSummary> | undefined;

function sanitizeSegment(value: string): string {
    return value
        .trim()
        .replace(/[^a-zA-Z0-9_]+/g, "_")
        .replace(/_+/g, "_")
        .replace(/^_+|_+$/g, "") || "tool";
}

function buildLocalToolName(serverName: string, toolName: string): string {
    if (serverName === BUILTIN_LOCAL_MCP_SERVER_NAME) {
        return toolName;
    }

    return `mcp__${sanitizeSegment(serverName)}__${sanitizeSegment(toolName)}`;
}

function buildHttpUrl(host: string, port: number): string {
    const normalizedHost = host.includes(":") && !host.startsWith("[")
        ? `[${host}]`
        : host;

    return `http://${normalizedHost}:${port}/mcp`;
}

function buildBuiltinMcpServerConfig(): McpServerConfig | undefined {
    if (Environment.DISABLE_LOCAL_TOOLS) {
        return undefined;
    }

    return {
        name: BUILTIN_LOCAL_MCP_SERVER_NAME,
        transport: "http",
        url: buildHttpUrl(Environment.BUILTIN_MCP_SERVER_HOST, Environment.BUILTIN_MCP_SERVER_PORT),
    };
}

function buildTool(serverName: string, tool: McpToolDefinition): AiTool {
    const localName = buildLocalToolName(serverName, tool.name);
    const description = tool.description?.trim()
        ? `[MCP ${serverName}] ${tool.description.trim()}`
        : `[MCP ${serverName}] ${tool.name}`;

    return {
        type: "function",
        function: {
            name: localName,
            description,
            parameters: convertJsonSchemaToToolParameters(tool.inputSchema),
        },
    };
}

async function loadServer(
    config: McpServerConfig,
    nextToolBindings: Map<string, McpToolBinding>,
    nextClients: Map<string, McpClient>,
): Promise<{loaded: boolean; tools: number}> {
    const client = new McpClient(config);
    nextClients.set(config.name, client);

    try {
        const remoteTools = await client.listTools();
        let loaded = 0;

        for (const remoteTool of remoteTools) {
            const localName = buildLocalToolName(config.name, remoteTool.name);
            if (nextToolBindings.has(localName)) {
                logger.warn("tool.duplicate", {
                    server: config.name,
                    tool: remoteTool.name,
                    localName,
                });
                continue;
            }

            const binding: McpToolBinding = {
                server: config,
                client,
                remoteToolName: remoteTool.name,
                localToolName: localName,
                tool: buildTool(config.name, remoteTool),
            };

            nextToolBindings.set(localName, binding);
            loaded += 1;
        }

        logger.info("server.loaded", {
            server: config.name,
            transport: config.transport,
            tools: loaded,
        });
        return {loaded: true, tools: loaded};
    } catch (error) {
        logger.error("server.failed", {
            server: config.name,
            transport: config.transport,
            error: error instanceof Error ? error.message : String(error),
        });
        await client.close().catch(() => undefined);
        nextClients.delete(config.name);
        return {loaded: false, tools: 0};
    }
}

async function loadMcpTools(): Promise<McpInitSummary> {
    const nextToolBindings = new Map<string, McpToolBinding>();
    const nextClients = new Map<string, McpClient>();

    const builtinConfig = buildBuiltinMcpServerConfig();
    const configs = parseMcpServerConfigs(Environment.MCP_SERVERS);
    const allConfigs = builtinConfig ? [builtinConfig, ...configs] : configs;

    const results: Array<{loaded: boolean; tools: number}> = [];
    if (builtinConfig) {
        results.push(await loadServer(builtinConfig, nextToolBindings, nextClients));
    }

    results.push(...await Promise.all(configs.map(config => loadServer(config, nextToolBindings, nextClients))));

    const previousClients = [...clients.values()];
    toolBindings.clear();
    clients.clear();

    for (const [localName, binding] of nextToolBindings) {
        toolBindings.set(localName, binding);
    }

    for (const [serverName, client] of nextClients) {
        clients.set(serverName, client);
    }

    await Promise.all(previousClients.map(client => client.close().catch(() => undefined)));

    return {
        servers: allConfigs.length,
        loadedServers: results.filter(result => result.loaded).length,
        tools: [...results].reduce((sum, result) => sum + result.tools, 0),
        failedServers: allConfigs.filter((_, index) => !results[index]?.loaded).map(config => config.name),
    };
}

export async function initializeMcpTools(): Promise<McpInitSummary> {
    if (loadPromise) return loadPromise;

    const currentLoadPromise = loadMcpTools();
    loadPromise = currentLoadPromise;

    try {
        const summary = await currentLoadPromise;
        logger.info("init.done", summary);
        return summary;
    } catch (error) {
        logger.error("init.failed", {error: error instanceof Error ? error.message : String(error)});
        throw error;
    } finally {
        if (loadPromise === currentLoadPromise) {
            loadPromise = undefined;
        }
    }
}

export async function refreshMcpTools(): Promise<McpInitSummary> {
    if (loadPromise) return loadPromise;

    const currentLoadPromise = loadMcpTools();
    loadPromise = currentLoadPromise;

    try {
        const summary = await currentLoadPromise;
        logger.info("refresh.done", summary);
        return summary;
    } catch (error) {
        logger.error("refresh.failed", {error: error instanceof Error ? error.message : String(error)});
        throw error;
    } finally {
        if (loadPromise === currentLoadPromise) {
            loadPromise = undefined;
        }
    }
}

export function getMcpTools(): AiTool[] {
    return [...toolBindings.values()].map(binding => binding.tool);
}

export function getMcpToolHandlers(): Record<string, ToolHandler> {
    const handlers: Record<string, ToolHandler> = {};

    for (const binding of toolBindings.values()) {
        handlers[binding.localToolName] = async args => {
            const normalized = normalizeToolArguments(args, undefined);
            return binding.client.callTool(binding.remoteToolName, normalized);
        };
    }

    return handlers;
}

export function getMcpToolPrompts(_toolNames: string[]): string[] {
    return [];
}

export async function shutdownMcpTools(): Promise<void> {
    loadPromise = undefined;

    const pendingClients = [...clients.values()];
    toolBindings.clear();

    await Promise.all(pendingClients.map(client => client.close().catch(() => undefined)));
    clients.clear();
}
