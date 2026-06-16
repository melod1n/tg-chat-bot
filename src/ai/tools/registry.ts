import {Environment} from "../../common/environment.js";
import type {AiTool} from "../tool-types.js";
import type {ToolHandler} from "./types.js";
import {dateTimeToolPrompt, getCurrentDateTime, getCurrentDateTimeTool} from "./datetime.js";
import {shellExecute, shellExecuteTool, shellExecuteToolPrompt} from "./shell.js";
import {getWeather, getWeatherTool, weatherToolPrompt} from "./weather.js";
import {getFinancialMarketData as getFinancialMarketDataTool, getMarketRates, getFinancialMarketDataToolPrompt} from "./market-rates.js";
import {pythonInterpreterTool, pythonInterpreterToolPrompt, runPythonInterpreter} from "./python-interpretator.js";
import type {PYTHON_INTERPRETER_TOOL_NAME} from "./python-interpretator.js";
import {
    beginFileWrite,
    beginFileWriteTool,
    cancelFileWrite,
    cancelFileWriteTool,
    copyPath,
    copyPathTool,
    createDirectory,
    createDirectoryTool,
    createFile,
    createFileTool,
    deletePath,
    deletePathTool,
    editFilePatch,
    editFilePatchTool,
    fileToolsToolPrompt,
    finishFileWrite,
    finishFileWriteTool,
    listDirectory,
    listDirectoryTool,
    readFile,
    readFileTool,
    renamePath,
    renamePathTool,
    searchFiles,
    searchFilesTool,
    sendFileAsAttachment,
    sendFileAsAttachmentTool,
    updateFile,
    updateFileTool,
    writeFileChunk,
    writeFileChunkTool,
} from "./files.js";
import {executeMemoryTool, memoryToolPrompt, memoryTools} from "./user-memory.js";
import type {MemoryToolName} from "./user-memory.js";
import {webSearch, webSearchTool, webSearchToolPrompt} from "./web-search.js";
import {
    deleteNote,
    deleteNoteTool,
    getNoteContent,
    getNoteContentTool,
    listNotes,
    listNotesTool,
    sendNoteAsFile,
    sendNoteAsFileTool,
    updateNoteContent,
    updateNoteContentTool,
} from "./notes.js";
import {createNote, createNoteTool} from "./create-note.js";
import {searchNotes, searchNotesTool} from "./search-notes.js";

type LocalToolSpec = {
    tool: AiTool;
    handler: ToolHandler;
    prompt?: string;
    creatorOnly?: boolean;
    enabled?: () => boolean;
};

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

function parseToolNameSet(raw: string | undefined): Set<string> | undefined {
    if (!raw?.trim()) return undefined;

    const names = raw
        .split(",")
        .map(item => item.trim().toLowerCase())
        .filter(Boolean);

    return names.length ? new Set(names) : undefined;
}

function isToolAllowed(toolName: string): boolean {
    if (Environment.DISABLE_LOCAL_TOOLS) {
        return false;
    }

    const allowlist = parseToolNameSet(Environment.LOCAL_TOOL_ALLOWLIST);
    if (allowlist && !allowlist.has(toolName.toLowerCase())) {
        return false;
    }

    const denylist = parseToolNameSet(Environment.LOCAL_TOOL_DENYLIST);
    if (denylist && denylist.has(toolName.toLowerCase())) {
        return false;
    }

    return true;
}

function createMemoryToolHandler(toolName: MemoryToolName): ToolHandler {
    return async (args, context) => {
        const userId = typeof args?.userId === "number" ? args.userId : undefined;

        if (!userId) {
            return {success: false, error: "Missing userId"};
        }

        return executeMemoryTool(toolName, {
            userId,
            content: typeof args?.content === "string" ? args.content : undefined,
        }, context);
    };
}

const FILE_TOOL_ENABLED = () => Boolean(Environment.FILE_TOOLS_ROOT_DIR && Environment.ENABLE_FS_TOOLS);

const LOCAL_TOOL_SPECS: LocalToolSpec[] = [
    {tool: getCurrentDateTimeTool, handler: getCurrentDateTime, prompt: dateTimeToolPrompt},
    {tool: getFinancialMarketDataTool, handler: getMarketRates, prompt: getFinancialMarketDataToolPrompt},
    {tool: getWeatherTool, handler: getWeather, prompt: weatherToolPrompt, enabled: () => Boolean(Environment.OPEN_WEATHER_MAP_API_KEY)},
    {tool: webSearchTool, handler: webSearch, prompt: webSearchToolPrompt, enabled: () => Boolean(Environment.BRAVE_SEARCH_API_KEY)},
    {tool: shellExecuteTool, handler: shellExecute, prompt: shellExecuteToolPrompt, creatorOnly: true, enabled: () => Environment.ENABLE_UNSAFE_EVAL},
    {tool: pythonInterpreterTool, handler: (args, context) => runPythonInterpreter(args, context?.pythonInputFiles ? {inputFiles: context.pythonInputFiles} : undefined), prompt: pythonInterpreterToolPrompt, creatorOnly: true, enabled: () => Environment.ENABLE_PYTHON_INTERPRETER},

    {tool: readFileTool, handler: readFile, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: listDirectoryTool, handler: listDirectory, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: searchFilesTool, handler: searchFiles, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: createFileTool, handler: createFile, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: beginFileWriteTool, handler: beginFileWrite, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: writeFileChunkTool, handler: writeFileChunk, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: finishFileWriteTool, handler: finishFileWrite, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: cancelFileWriteTool, handler: cancelFileWrite, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: sendFileAsAttachmentTool, handler: sendFileAsAttachment, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: createDirectoryTool, handler: createDirectory, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: copyPathTool, handler: copyPath, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: updateFileTool, handler: updateFile, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: editFilePatchTool, handler: editFilePatch, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: renamePathTool, handler: renamePath, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},
    {tool: deletePathTool, handler: deletePath, prompt: fileToolsToolPrompt, enabled: FILE_TOOL_ENABLED},

    {tool: listNotesTool, handler: listNotes},
    {tool: getNoteContentTool, handler: getNoteContent},
    {tool: updateNoteContentTool, handler: updateNoteContent},
    {tool: deleteNoteTool, handler: deleteNote},
    {tool: sendNoteAsFileTool, handler: sendNoteAsFile},
    {tool: searchNotesTool, handler: searchNotes},
    {tool: createNoteTool, handler: createNote},

    ...memoryTools.map(tool => ({
        tool,
        handler: createMemoryToolHandler(tool.function.name as MemoryToolName),
        prompt: memoryToolPrompt,
    })),
];

function getEnabledLocalToolSpecs(forCreator?: boolean): LocalToolSpec[] {
    if (Environment.DISABLE_LOCAL_TOOLS) {
        return [];
    }

    return LOCAL_TOOL_SPECS.filter(spec => {
        if (spec.enabled && !spec.enabled()) {
            return false;
        }

        if (!isToolAllowed(spec.tool.function.name)) {
            return false;
        }

        if (spec.creatorOnly && !forCreator) {
            return false;
        }

        return true;
    });
}

export const getTools = (forCreator?: boolean) => getEnabledLocalToolSpecs(forCreator).map(spec => spec.tool);

export const getToolHandlers = () => Object.fromEntries(
    getEnabledLocalToolSpecs(true).map(spec => [spec.tool.function.name, spec.handler]),
);

export function getToolPrompts(toolNames: string[]): string[] {
    if (Environment.DISABLE_LOCAL_TOOLS) {
        return [];
    }

    const prompts = new Set<string>();
    const toolNameSet = new Set(toolNames);

    for (const spec of getEnabledLocalToolSpecs(true)) {
        if (spec.prompt && toolNameSet.has(spec.tool.function.name)) {
            prompts.add(spec.prompt);
        }
    }

    return [...prompts];
}
