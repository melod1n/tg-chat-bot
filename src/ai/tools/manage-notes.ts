import type {AiTool, AiJsonObject, AiJsonValue} from "../tool-types.js";
import {listNotes, getNoteContent, updateNoteContent, deleteNote, sendNoteAsFile} from "./notes.js";
import {createNote} from "./create-note.js";
import {searchNotes} from "./search-notes.js";
import {asNonEmptyString} from "./utils.js";

export const manageNotesTool = {
    type: "function",
    function: {
        name: "manage_notes",
        description: "Manage Markdown notes: list, get, create, update, delete, search, and send as Telegram file attachment. Use this for ALL note operations.",
        parameters: {
            type: "object",
            properties: {
                action: {
                    type: "string",
                    enum: ["list", "get", "create", "update", "delete", "search", "send"],
                    description: "Action to perform. 'list' shows all notes. 'get' reads one note. 'create' makes a new note. 'update' replaces note content. 'delete' removes a note. 'search' finds notes by query. 'send' sends a note as a .md file attachment to the user."
                },
                fileName: {
                    type: "string",
                    description: "File name of the note, with or without .md extension. Required for: get, create, update, delete, send."
                },
                title: {
                    type: "string",
                    description: "Human-readable title for the note. Used with 'create' action. Falls back to fileName if omitted."
                },
                content: {
                    type: "string",
                    description: "Full Markdown content of the note. Required for: create, update."
                },
                query: {
                    type: "string",
                    description: "Search query — can be partial name, title, topic, keyword, or content. Required for: search."
                },
                limit: {
                    type: "integer",
                    description: "Max search results (1-10). Default 3. Only for: search.",
                    minimum: 1,
                    maximum: 10,
                    default: 3
                }
            },
            required: ["action"]
        }
    }
} satisfies AiTool;

export async function manageNotes(args?: AiJsonObject): Promise<AiJsonValue> {
    const action = asNonEmptyString(args?.action);
    switch (action) {
        case "list":   return listNotes();
        case "get":    return getNoteContent(args);
        case "create": return createNote(args);
        case "update": return updateNoteContent(args);
        case "delete": return deleteNote(args);
        case "search": return searchNotes(args);
        case "send":   return sendNoteAsFile(args);
        default:       return {success: false, error: `Unknown action: ${action}. Valid: list, get, create, update, delete, search, send.`};
    }
}

export const manageNotesToolPrompt = [
    "Use `manage_notes` for ALL note operations.",
    "- `action: \"list\"` — shows all notes (no other params needed).",
    "- `action: \"get\"` — reads a note by fileName.",
    "- `action: \"create\"` — makes a new note (requires fileName + content, optional title).",
    "- `action: \"update\"` — replaces note content (requires fileName + content).",
    "- `action: \"delete\"` — removes a note (requires fileName).",
    "- `action: \"search\"` — finds notes by query (requires query, optional limit).",
    "- `action: \"send\"` — sends a note as .md file attachment to the user (requires fileName).",
    "",
    "Notes are stored as Markdown (.md) files. fileName can be with or without .md extension.",
    "When creating, provide a clear title and well-formatted Markdown content.",
    "The file `index.md` is protected — never read/write/delete it directly.",
].join("\n");

export {GetNoteFileResultSchema} from "./notes.js";
export type {GetNoteFileResult} from "./notes.js";
