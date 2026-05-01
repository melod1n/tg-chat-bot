import {Environment} from "../../common/environment.js";
import {type AiJsonObject, type AiTool} from "../tool-types.js";
import type {ToolHandler} from "../tools/types.js";
import * as z from "zod/v4";
import {getCurrentDateTimeTool, getCurrentDateTime} from "../tools/datetime.js";
import {GET_FINANCIAL_MARKET_DATA_TOOL_NAME, getFinancialMarketData, getMarketRates} from "../tools/market-rates.js";
import {getWeatherTool, getWeather} from "../tools/weather.js";
import {webSearchTool, webSearch} from "../tools/web-search.js";
import {shellExecuteTool, shellExecute} from "../tools/shell.js";
import {pythonInterpreterTool, runPythonInterpreter} from "../tools/python-interpretator.js";
import {
    beginFileWriteTool,
    cancelFileWriteTool,
    copyPathTool,
    createDirectoryTool,
    createFileTool,
    deletePathTool,
    editFilePatchTool,
    finishFileWriteTool,
    listDirectoryTool,
    readFileTool,
    renamePathTool,
    searchFilesTool,
    sendFileAsAttachmentTool,
    updateFileTool,
    writeFileChunkTool,
    beginFileWrite,
    cancelFileWrite,
    copyPath,
    createDirectory,
    createFile,
    deletePath,
    editFilePatch,
    finishFileWrite,
    listDirectory,
    readFile,
    renamePath,
    searchFiles,
    sendFileAsAttachment,
    updateFile,
    writeFileChunk,
} from "../tools/files.js";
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
} from "../tools/notes.js";
import {createNote, createNoteTool} from "../tools/create-note.js";
import {searchNotes, searchNotesTool} from "../tools/search-notes.js";
import {executeMemoryTool, memoryTools, type MemoryRuntimeContext, type MemoryToolName} from "../tools/user-memory.js";

type ExportToolSpec = {
    name: string;
    description: string;
    inputSchema: z.ZodTypeAny;
    tool: AiTool;
    handler: ToolHandler;
};

type ExportRuntimeContextArgs = AiJsonObject & {
    __runtimeContext?: MemoryRuntimeContext & {
        pythonInputFiles?: NonNullable<Parameters<typeof runPythonInterpreter>[1]>["inputFiles"];
    };
};

function stripRuntimeContext(args?: AiJsonObject): {args?: AiJsonObject; runtimeContext?: ExportRuntimeContextArgs["__runtimeContext"]} {
    if (!args || typeof args !== "object") {
        return {};
    }

    const typedArgs = args as ExportRuntimeContextArgs;
    if (!typedArgs.__runtimeContext) {
        return {args};
    }

    const {__runtimeContext: _runtimeContext, ...rest} = typedArgs;
    return {args: rest as AiJsonObject, runtimeContext: _runtimeContext};
}

function toZodSchema(parameters: AiTool["function"]["parameters"] | undefined): z.ZodTypeAny {
    if (!parameters) {
        return z.object({}).strict();
    }

    switch (parameters.type) {
        case "object": {
            const shape: Record<string, z.ZodTypeAny> = {};
            const required = new Set(parameters.required ?? []);

            for (const [key, value] of Object.entries(parameters.properties ?? {})) {
                const schema = toZodSchema(value);
                shape[key] = required.has(key) ? schema : schema.optional();
            }

            let objectSchema = z.object(shape).strict();

            if (parameters.additionalProperties === true) {
                objectSchema = objectSchema.passthrough();
            }

            return objectSchema;
        }
        case "array": {
            const itemSchema = toZodSchema(parameters.items);
            let arraySchema = z.array(itemSchema);

            if (typeof parameters.minItems === "number") {
                arraySchema = arraySchema.min(parameters.minItems);
            }

            if (typeof parameters.maxItems === "number") {
                arraySchema = arraySchema.max(parameters.maxItems);
            }

            return arraySchema;
        }
        case "string": {
            if (Array.isArray(parameters.enum) && parameters.enum.length > 0) {
                const values = parameters.enum.filter((item): item is string => typeof item === "string" && item.length > 0);
                if (values.length > 0) {
                    return z.enum(values as [string, ...string[]]);
                }
            }
            return z.string();
        }
        case "number":
            return z.number();
        case "integer":
            return z.number().int();
        case "boolean":
            return z.boolean();
        default:
            return z.object({}).strict();
    }
}

function createExportToolSpec(tool: AiTool, handler: ToolHandler): ExportToolSpec {
    return {
        name: tool.function.name,
        description: tool.function.description ?? tool.function.name,
        inputSchema: toZodSchema(tool.function.parameters),
        tool,
        handler,
    };
}

const pythonInterpreterHandler: ToolHandler = args => {
    const {args: cleanArgs, runtimeContext} = stripRuntimeContext(args);
    return runPythonInterpreter(cleanArgs, runtimeContext?.pythonInputFiles ? {inputFiles: runtimeContext.pythonInputFiles} : undefined);
};

const BUILTIN_EXPORT_TOOL_SPEC_ENTRIES: Array<[string, ExportToolSpec]> = [
    [getCurrentDateTimeTool.function.name, createExportToolSpec(getCurrentDateTimeTool, getCurrentDateTime)],
    [GET_FINANCIAL_MARKET_DATA_TOOL_NAME, createExportToolSpec(getFinancialMarketData, getMarketRates)],
    [getWeatherTool.function.name, createExportToolSpec(getWeatherTool, getWeather)],
    [webSearchTool.function.name, createExportToolSpec(webSearchTool, webSearch)],
    [shellExecuteTool.function.name, createExportToolSpec(shellExecuteTool, shellExecute)],
    [pythonInterpreterTool.function.name, createExportToolSpec(pythonInterpreterTool, pythonInterpreterHandler)],
    [readFileTool.function.name, createExportToolSpec(readFileTool, readFile)],
    [listDirectoryTool.function.name, createExportToolSpec(listDirectoryTool, listDirectory)],
    [searchFilesTool.function.name, createExportToolSpec(searchFilesTool, searchFiles)],
    [createFileTool.function.name, createExportToolSpec(createFileTool, createFile)],
    [updateFileTool.function.name, createExportToolSpec(updateFileTool, updateFile)],
    [editFilePatchTool.function.name, createExportToolSpec(editFilePatchTool, editFilePatch)],
    [createDirectoryTool.function.name, createExportToolSpec(createDirectoryTool, createDirectory)],
    [copyPathTool.function.name, createExportToolSpec(copyPathTool, copyPath)],
    [renamePathTool.function.name, createExportToolSpec(renamePathTool, renamePath)],
    [deletePathTool.function.name, createExportToolSpec(deletePathTool, deletePath)],
    [sendFileAsAttachmentTool.function.name, createExportToolSpec(sendFileAsAttachmentTool, sendFileAsAttachment)],
    [beginFileWriteTool.function.name, createExportToolSpec(beginFileWriteTool, beginFileWrite)],
    [writeFileChunkTool.function.name, createExportToolSpec(writeFileChunkTool, writeFileChunk)],
    [finishFileWriteTool.function.name, createExportToolSpec(finishFileWriteTool, finishFileWrite)],
    [cancelFileWriteTool.function.name, createExportToolSpec(cancelFileWriteTool, cancelFileWrite)],
    [listNotesTool.function.name, createExportToolSpec(listNotesTool, listNotes)],
    [getNoteContentTool.function.name, createExportToolSpec(getNoteContentTool, getNoteContent)],
    [updateNoteContentTool.function.name, createExportToolSpec(updateNoteContentTool, updateNoteContent)],
    [deleteNoteTool.function.name, createExportToolSpec(deleteNoteTool, deleteNote)],
    [sendNoteAsFileTool.function.name, createExportToolSpec(sendNoteAsFileTool, sendNoteAsFile)],
    [searchNotesTool.function.name, createExportToolSpec(searchNotesTool, searchNotes)],
    [createNoteTool.function.name, createExportToolSpec(createNoteTool, createNote)],
    ...memoryTools.map<[string, ExportToolSpec]>(tool => [tool.function.name, createExportToolSpec(tool, async args => {
        const {args: cleanArgs, runtimeContext} = stripRuntimeContext(args);
        const userId = typeof cleanArgs?.userId === "number" ? cleanArgs.userId : undefined;
        if (!userId) {
            return {success: false, error: "Missing userId"};
        }

        return executeMemoryTool(tool.function.name as MemoryToolName, {
            userId,
            content: typeof cleanArgs?.content === "string" ? cleanArgs.content : undefined,
        }, runtimeContext);
    })]),
];

const BUILTIN_EXPORT_TOOL_SPECS: Record<string, ExportToolSpec> = Object.fromEntries(BUILTIN_EXPORT_TOOL_SPEC_ENTRIES);

function parseToolNameSet(raw: string | undefined): Set<string> | undefined {
    if (!raw?.trim()) return undefined;

    const names = raw
        .split(",")
        .map(item => item.trim().toLowerCase())
        .filter(Boolean);

    return names.length ? new Set(names) : undefined;
}

function isExportToolEnabled(toolName: string): boolean {
    const allowlist = parseToolNameSet(Environment.BUILTIN_MCP_EXPORT_ALLOWLIST);
    if (allowlist && !allowlist.has(toolName.toLowerCase())) return false;

    const denylist = parseToolNameSet(Environment.BUILTIN_MCP_EXPORT_DENYLIST);
    if (denylist && denylist.has(toolName.toLowerCase())) return false;

    return true;
}

export function getBuiltinMcpExportToolNames(): string[] {
    return Object.keys(BUILTIN_EXPORT_TOOL_SPECS).filter(isExportToolEnabled);
}

export function getBuiltinMcpExportTools(): AiTool[] {
    return getBuiltinMcpExportToolNames().map(toolName => BUILTIN_EXPORT_TOOL_SPECS[toolName]!.tool);
}

export function getBuiltinMcpExportToolSpecs(): ExportToolSpec[] {
    return getBuiltinMcpExportToolNames().map(toolName => BUILTIN_EXPORT_TOOL_SPECS[toolName]!);
}

export function getBuiltinMcpExportToolHandlers(): Record<string, ToolHandler> {
    const handlers: Record<string, ToolHandler> = {};

    for (const toolName of getBuiltinMcpExportToolNames()) {
        handlers[toolName] = BUILTIN_EXPORT_TOOL_SPECS[toolName]!.handler;
    }

    return handlers;
}

export function getBuiltinMcpExportSignature(): string {
    return getBuiltinMcpExportToolNames().sort().join("|");
}
