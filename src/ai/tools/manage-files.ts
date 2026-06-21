import {
    readFile, listDirectory, searchFiles, createFile, updateFile, editFilePatch,
    createDirectory, copyPath, renamePath, deletePath, sendFileAsAttachment,
    beginFileWrite, writeFileChunk, finishFileWrite, cancelFileWrite,
} from "./files.js";
import {asNonEmptyString} from "./utils.js";
import type {AiJsonObject, AiJsonValue, AiTool} from "../tool-types.js";

// Re-export types needed by other modules
export {SendFileAttachmentResultSchema} from "./files.js";
export type {SendFileAttachmentResult} from "./files.js";

export const manageFilesTool = {
    type: "function",
    function: {
        name: "manage_files",
        description: "File system operations inside the root directory. Supports reading, writing, searching, editing, directory management, file attachments, and chunked writing for large files. All paths must be relative — no ../ or absolute paths. No symlinks allowed.",
        parameters: {
            type: "object",
            properties: {
                action: {
                    type: "string",
                    enum: ["read", "list", "search", "create", "update", "edit", "mkdir", "copy", "move", "delete", "send", "begin_write", "write_chunk", "finish_write", "cancel_write"],
                    description: "Action to perform. read=read file content. list=list directory entries. search=find files by name/content. create=make new file. update=replace/append/prepend file. edit=patch file with exact-match operations. mkdir=create directory. copy=copy file/dir. move=rename/move file/dir. delete=remove file/dir. send=send file as attachment to user. begin_write/ write_chunk/finish_write/cancel_write=chunked large file writing workflow."
                },
                path:           { type: "string",  description: "Relative file or directory path. Required for: read, list, create, update, edit, mkdir, delete, send, begin_write." },
                sourcePath:     { type: "string",  description: "Source path for copy/move. Required for: copy, move." },
                targetPath:     { type: "string",  description: "Target path for copy/move. Required for: copy, move." },
                content:        { type: "string",  description: "File content as UTF-8 string. Required for: create, update. Optional for: edit (as replace text)." },
                query:          { type: "string",  description: "Search query — case-insensitive substring in file/dir names. Required for: search (unless contentQuery provided)." },
                contentQuery:   { type: "string",  description: "Exact text to find inside files. Optional for: search." },
                mode:           { type: "string",  enum: ["replace", "append", "prepend"], description: "Update mode. For: update. Default: replace." },
                overwrite:      { type: "boolean", description: "Allow overwriting existing files. For: create, copy, move, begin_write. Default: false." },
                recursive:      { type: "boolean", description: "Apply recursively to directories. For: search, copy, mkdir, delete. Default: true for search/mkdir, false for copy/delete." },
                createParents:  { type: "boolean", description: "Auto-create parent directories. For: create, copy, move, begin_write. Default: true for create/copy, false for move." },
                maxBytes:       { type: "number",  description: "Max bytes to read/send. For: read (max 128 MiB), send (max 20 MiB)." },
                maxResults:     { type: "number",  description: "Max search results. For: search. Max: 100." },
                extensions:     { type: "array", items: { type: "string" }, description: "File extensions filter. For: search. Example: [\".ts\", \".js\"]." },
                caseSensitive:  { type: "boolean", description: "Case-sensitive search. For: search. Default: false." },
                includeDirectories: { type: "boolean", description: "Include matching dirs in results. For: search. Default: false." },
                operations: { type: "array", description: "Patch operations array. For: edit. Each operation: {type: 'replace'|'insert_before'|'insert_after'|'delete', search: string, replace?: string}." },
                dryRun:         { type: "boolean", description: "Preview patch without writing. For: edit. Default: false." },
                createBackup:   { type: "boolean", description: "Create .bak file before edit. For: edit. Default: false." },
                sessionId:      { type: "string",  description: "Session ID from begin_write. Required for: write_chunk, finish_write, cancel_write." },
                chunkIndex:     { type: "number",  description: "Sequential chunk number starting from 1. Required for: write_chunk." },
                chunk:          { type: "string",  description: "UTF-8 chunk data (max 64 KiB). Required for: write_chunk." },
                fileName:       { type: "string",  description: "Visible attachment file name. Optional for: send." },
            },
            required: ["action"]
        }
    }
} satisfies AiTool;

export async function manageFiles(args?: AiJsonObject): Promise<AiJsonValue> {
    const action = asNonEmptyString(args?.action);
    switch (action) {
        case "read":          return readFile(args);
        case "list":          return listDirectory(args);
        case "search":        return searchFiles(args);
        case "create":        return createFile(args);
        case "update":        return updateFile(args);
        case "edit":          return editFilePatch(args);
        case "mkdir":         return createDirectory(args);
        case "copy":          return copyPath(args);
        case "move":          return renamePath(args);
        case "delete":        return deletePath(args);
        case "send":          return sendFileAsAttachment(args);
        case "begin_write":   return beginFileWrite(args);
        case "write_chunk":   return writeFileChunk(args);
        case "finish_write":  return finishFileWrite(args);
        case "cancel_write":  return cancelFileWrite(args);
        default:              return { ok: false, error: `Unknown action: ${action}. Valid: read, list, search, create, update, edit, mkdir, copy, move, delete, send, begin_write, write_chunk, finish_write, cancel_write.` };
    }
}

export const manageFilesToolPrompt = [
    "Use `manage_files` for ALL file system operations inside the root directory.",
    "All paths must be relative — no ../ or absolute paths. No symlinks allowed.",
    "",
    "Reading: action='read' (path) or action='list' (path, optional) or action='search' (query and/or contentQuery).",
    "Writing small files: action='create' (path, content, optional overwrite/createParents).",
    "Writing large files: action='begin_write' (path, optional overwrite/createParents) → 'write_chunk' (sessionId, chunkIndex, chunk) → 'finish_write' (sessionId). Cancel with 'cancel_write' (sessionId).",
    "Updating: action='update' (path, content, optional mode=replace|append|prepend).",
    "Editing: action='edit' (path, operations). Read file first with action='read', copy search fragments exactly.",
    "Directories: action='mkdir' (path), 'copy' (sourcePath, targetPath), 'move' (sourcePath, targetPath), 'delete' (path, optional recursive).",
    "Attachments: action='send' (path, optional fileName/maxBytes) when user asks to receive/download/export a file.",
].join("\n");
