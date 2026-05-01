import {randomUUID} from "node:crypto";
import {createServer, type IncomingMessage, type Server, type ServerResponse} from "node:http";
import {McpServer} from "@modelcontextprotocol/server";
import {NodeStreamableHTTPServerTransport} from "@modelcontextprotocol/node";
import {Environment} from "../../common/environment.js";
import {toolsLogger} from "../tools/tool-logger.js";
import {getBuiltinMcpExportSignature, getBuiltinMcpExportToolHandlers, getBuiltinMcpExportToolSpecs} from "./mcp-export-registry.js";

const logger = toolsLogger.child("builtin-mcp-server");

type RunningBuiltinMcpServer = {
    httpServer: Server;
    mcpServer: McpServer;
    transport: NodeStreamableHTTPServerTransport;
    host: string;
    port: number;
    exportSignature: string;
};

let runningServer: RunningBuiltinMcpServer | undefined;
let lifecycleQueue: Promise<void> = Promise.resolve();
let bootHost: string | undefined;
let bootPort: number | undefined;

function enqueueLifecycle(task: () => Promise<void>): Promise<void> {
    const next = lifecycleQueue.then(task, task);
    lifecycleQueue = next.then(() => undefined, () => undefined);
    return next;
}

function resolveBootHost(): string {
    bootHost ??= Environment.BUILTIN_MCP_SERVER_HOST;
    return bootHost;
}

function resolveBootPort(): number {
    bootPort ??= Environment.BUILTIN_MCP_SERVER_PORT;
    return bootPort;
}

function createBuiltinMcpServer(): McpServer {
    const server = new McpServer({
        name: "tg-chat-bot-builtin",
        version: "1.0.0",
    });

    for (const tool of getBuiltinMcpExportToolSpecs()) {
        server.registerTool(
            tool.name,
            {
                description: tool.description,
                inputSchema: tool.inputSchema,
            },
            async (args: unknown) => {
                const handler = getBuiltinMcpExportToolHandlers()[tool.name];
                const result = await handler?.(args as never);
                return {
                    content: [{type: "text", text: JSON.stringify(result ?? null)}],
                };
            },
        );
    }

    return server;
}

async function closeRunningServer(): Promise<void> {
    if (!runningServer) return;

    const current = runningServer;
    runningServer = undefined;

    try {
        await new Promise<void>(resolve => current.httpServer.close(() => resolve()));
    } catch (error) {
        logger.error("http.close.failed", {error: error instanceof Error ? error.message : String(error)});
    }

    try {
        await current.transport.close();
    } catch (error) {
        logger.error("transport.close.failed", {error: error instanceof Error ? error.message : String(error)});
    }

    try {
        await current.mcpServer.close();
    } catch (error) {
        logger.error("server.close.failed", {error: error instanceof Error ? error.message : String(error)});
    }

    logger.info("stopped", {host: current.host, port: current.port});
}

async function startRunningServer(): Promise<void> {
    const host = resolveBootHost();
    const port = resolveBootPort();
    const exportSignature = getBuiltinMcpExportSignature();

    if (!Environment.BUILTIN_MCP_SERVER_ENABLED || exportSignature.length === 0) {
        return;
    }

    const mcpServer = createBuiltinMcpServer();
    const transport = new NodeStreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
    });

    await mcpServer.connect(transport);

    const httpServer = createServer((req: IncomingMessage, res: ServerResponse) => {
        void (async () => {
            try {
                if (req.url && new URL(req.url, `http://${req.headers.host ?? host}`).pathname !== "/mcp") {
                    res.statusCode = 404;
                    res.end("Not Found");
                    return;
                }

                await transport.handleRequest(req, res);
            } catch (error) {
                logger.error("request.failed", {
                    error: error instanceof Error ? error.message : String(error),
                });

                if (!res.headersSent) {
                    res.statusCode = 500;
                    res.setHeader("content-type", "application/json; charset=utf-8");
                    res.end(JSON.stringify({
                        jsonrpc: "2.0",
                        error: {code: -32603, message: "Internal server error"},
                        id: null,
                    }));
                }
            }
        })().catch(error => {
            logger.error("request.unhandled", {error: error instanceof Error ? error.message : String(error)});
        });
    });

    await new Promise<void>((resolve, reject) => {
        const onError = (error: Error) => {
            httpServer.off("listening", onListening);
            reject(error);
        };

        const onListening = () => {
            httpServer.off("error", onError);
            resolve();
        };

        httpServer.once("error", onError);
        httpServer.once("listening", onListening);
        httpServer.listen(port, host);
    });

    runningServer = {
        httpServer,
        mcpServer,
        transport,
        host,
        port,
        exportSignature,
    };

    logger.info("started", {host, port, tools: exportSignature ? exportSignature.split("|").filter(Boolean).length : 0});
}

export async function startBuiltinMcpServer(): Promise<void> {
    await enqueueLifecycle(async () => {
        if (runningServer) return;

        try {
            await startRunningServer();
        } catch (error) {
            logger.error("start.failed", {error: error instanceof Error ? error.message : String(error)});
        }
    });
}

export async function stopBuiltinMcpServer(): Promise<void> {
    await enqueueLifecycle(async () => {
        await closeRunningServer();
    });
}

export async function refreshBuiltinMcpServer(): Promise<void> {
    await enqueueLifecycle(async () => {
        const shouldRun = Environment.BUILTIN_MCP_SERVER_ENABLED && getBuiltinMcpExportSignature().length > 0;

        if (!shouldRun) {
            await closeRunningServer();
            return;
        }

        const nextSignature = getBuiltinMcpExportSignature();

        if (runningServer && runningServer.exportSignature === nextSignature) {
            return;
        }

        await closeRunningServer();

        try {
            await startRunningServer();
        } catch (error) {
            logger.error("refresh.failed", {error: error instanceof Error ? error.message : String(error)});
        }
    });
}
