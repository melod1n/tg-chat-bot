import {Environment} from "../../common/environment.js";
import {AiTool} from "../tool-types.js";
import {WEB_SEARCH_TOOL_NAME, webSearchToolPrompt} from "./web-search.js";
import {getCurrentDateTimeTool} from "./datetime.js";
import {shellExecuteTool} from "./shell.js";
import {getWeatherTool} from "./weather.js";
import {
    GET_FINANCIAL_MARKET_DATA_TOOL_NAME,
    getFinancialMarketData,
    getFinancialMarketDataToolPrompt,
} from "./market-rates.js";
import {pythonInterpreterTool} from "./python-interpretator.js";
import {beginFileWriteTool, cancelFileWriteTool, copyPathTool, createDirectoryTool, createFileTool, deletePathTool, editFilePatchTool, fileToolsToolPrompt, finishFileWriteTool, listDirectoryTool, readFileTool, renamePathTool, searchFilesTool, sendFileAsAttachmentTool, updateFileTool, writeFileChunkTool} from "./files.js";
import {memoryToolPrompt, memoryTools} from "./user-memory.js";
import {getMcpToolHandlers, getMcpToolPrompts, getMcpTools} from "../mcp/mcp-registry.js";
import {getBuiltinMcpExportToolHandlers, getBuiltinMcpExportTools} from "../mcp/mcp-export-registry.js";

export const defaultTools: AiTool[] = [
    getCurrentDateTimeTool,
    getFinancialMarketData,
    ...memoryTools,
];

export const defaultToolNames = defaultTools.map(tool => tool.function.name);

export const fileTools = [
    readFileTool,
    listDirectoryTool,
    searchFilesTool,

    createFileTool,
    beginFileWriteTool,
    writeFileChunkTool,
    finishFileWriteTool,
    cancelFileWriteTool,

    sendFileAsAttachmentTool,

    createDirectoryTool,
    copyPathTool,
    updateFileTool,
    editFilePatchTool,
    renamePathTool,
    deletePathTool,
] satisfies AiTool[];

function isExternalMcpToolName(toolName: string): boolean {
    return toolName.startsWith("mcp__");
}

export const getTools = (forCreator?: boolean) => {
    const mcpTools = getMcpTools();

    if (Environment.DISABLE_LOCAL_TOOLS) {
        return mcpTools;
    }

    const builtinTools = getBuiltinMcpExportTools().filter(tool => {
        const toolName = tool.function.name;

        if (toolName === WEB_SEARCH_TOOL_NAME) {
            return Boolean(Environment.BRAVE_SEARCH_API_KEY);
        }

        if (toolName === getWeatherTool.function.name) {
            return Boolean(Environment.OPEN_WEATHER_MAP_API_KEY);
        }

        if (fileTools.some(fileTool => fileTool.function.name === toolName)) {
            return Boolean(Environment.FILE_TOOLS_ROOT_DIR && Environment.ENABLE_FS_TOOLS);
        }

        if (toolName === pythonInterpreterTool.function.name) {
            return Boolean(forCreator && Environment.ENABLE_PYTHON_INTERPRETER);
        }

        if (toolName === shellExecuteTool.function.name) {
            return Boolean(forCreator && Environment.ENABLE_UNSAFE_EVAL);
        }

        return true;
    });

    return [...builtinTools, ...mcpTools];
};

export const getToolHandlers = () => {
    if (Environment.DISABLE_LOCAL_TOOLS) {
        return getMcpToolHandlers();
    }

    return {
        ...getBuiltinMcpExportToolHandlers(),
        ...getMcpToolHandlers(),
    };
};

export function getToolPrompts(toolNames: string[]): string[] {
    if (Environment.DISABLE_LOCAL_TOOLS) {
        return getMcpToolPrompts(toolNames);
    }

    const prompts: string[] = [];
    const memoryToolNames = new Set<string>(memoryTools.map(tool => tool.function.name));
    let memoryPromptAdded = false;

    for (const toolName of toolNames) {
        if (isExternalMcpToolName(toolName)) {
            continue;
        }

        if (!prompts.includes(fileToolsToolPrompt) &&
            fileTools.map(t => t.function.name).includes(toolName)) {
            prompts.push(fileToolsToolPrompt);
            continue;
        }

        if (memoryToolNames.has(toolName)) {
            if (!memoryPromptAdded) {
                prompts.push(memoryToolPrompt);
                memoryPromptAdded = true;
            }
            continue;
        }

        switch (toolName) {
            case GET_FINANCIAL_MARKET_DATA_TOOL_NAME:
                prompts.push(getFinancialMarketDataToolPrompt);
                break;
            case WEB_SEARCH_TOOL_NAME:
                prompts.push(webSearchToolPrompt);
                break;
            default:
                break;
        }
    }

    prompts.push(...getMcpToolPrompts(toolNames));
    return prompts;
}
