import type {ToolCallData} from "./unified-ai-runner.shared.js";

export const PSEUDO_TOOL_CALL_FALLBACK_TEXT = "Я попытался вызвать инструмент некорректно. Пожалуйста, повторите запрос.";

const GUARDED_PSEUDO_TOOL_NAMES = new Set([
    "local_python_interpreter",
    "web_search",
    "get_datetime",
    "get_financial_market_data",
]);

export function detectPseudoToolCallStart(text: string): string | null {
    // Search for guarded tool names anywhere in the text
    for (const toolName of GUARDED_PSEUDO_TOOL_NAMES) {
        const idx = text.indexOf(toolName);
        if (idx === -1) continue;
        const after = text.slice(idx + toolName.length);
        const trimmedAfter = after.trimStart();
        if (trimmedAfter.startsWith("({") || trimmedAfter.startsWith("{")) {
            return toolName;
        }
    }
    return null;
}

export function parsePseudoToolCall(text: string, idPrefix = "pseudo"): ToolCallData | null {
    // 1. Find the tool call within the text (not just at start)
    let toolName: string | null = null;
    let startIndex = -1;
    for (const candidate of GUARDED_PSEUDO_TOOL_NAMES) {
        const idx = text.indexOf(candidate);
        if (idx === -1) continue;
        // Check if followed by ( + optional whitespace + { or just {
        const after = text.slice(idx + candidate.length);
        const trimmedAfter = after.trimStart();
        if (trimmedAfter.startsWith("({") || trimmedAfter.startsWith("{")) {
            toolName = candidate;
            startIndex = idx;
            break;
        }
    }
    if (!toolName || startIndex === -1) return null;

    // Extract the substring starting at the tool name
    let slice = text.slice(startIndex);

    // 2. Strip markdown code fences if present (```python ... ```)
    slice = stripMarkdownFences(slice);

    // 3. Parse: find the opening brace
    let index = toolName.length;
    index = skipWhitespace(slice, index);

    if (slice[index] === "(") {
        index = skipWhitespace(slice, index + 1);
    }

    if (slice[index] !== "{") return null;

    const objectEnd = findBalancedJsonObjectEnd(slice, index);
    if (objectEnd === null) return null;

    let argumentsText = slice.slice(index, objectEnd + 1);

    // 4. Try parsing, with sanitization retry
    let parsed = parseJsonObject(argumentsText);
    if (!parsed) {
        const sanitized = sanitizeJsonForParsing(argumentsText);
        if (sanitized !== argumentsText) {
            argumentsText = sanitized;
            parsed = parseJsonObject(argumentsText);
        }
    }

    // 5. Fallback: regex-based code extraction
    if (!parsed) {
        const codeMatch = argumentsText.match(/"code"\s*:\s*"((?:[^"\\]|\\.)*)"/s);
        if (codeMatch && codeMatch[1] !== undefined) {
            argumentsText = `{"code": ${JSON.stringify(codeMatch[1])}}`;
            parsed = parseJsonObject(argumentsText);
        }
    }

    if (!parsed) return null;

    return {
        id: `${idPrefix}_${toolName}_${Date.now()}`,
        name: toolName,
        argumentsText,
    };
}

function skipWhitespace(text: string, index: number): number {
    while (index < text.length && /\s/.test(text[index] ?? "")) {
        index++;
    }

    return index;
}

function findBalancedJsonObjectEnd(text: string, startIndex: number): number | null {
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let index = startIndex; index < text.length; index++) {
        const char = text[index];

        if (inString) {
            if (escaped) {
                escaped = false;
            } else if (char === "\\") {
                escaped = true;
            } else if (char === '"') {
                inString = false;
            }

            continue;
        }

        if (char === '"') {
            inString = true;
            continue;
        }

        if (char === "{") {
            depth++;
            continue;
        }

        if (char === "}") {
            depth--;
            if (depth === 0) return index;
            if (depth < 0) return null;
        }
    }

    return null;
}

function sanitizeJsonForParsing(jsonText: string): string {
    // Replace literal control characters inside JSON strings.
    // This handles cases where the model outputs actual newlines instead of \n.
    let result = "";
    let inString = false;
    let escaped = false;

    for (let i = 0; i < jsonText.length; i++) {
        const char = jsonText[i]!;

        if (!inString) {
            result += char;
            if (char === '"') inString = true;
            continue;
        }

        // Inside string
        if (escaped) {
            result += char;
            escaped = false;
            continue;
        }

        if (char === "\\") {
            result += char;
            escaped = true;
            continue;
        }

        if (char === '"') {
            result += char;
            inString = false;
            continue;
        }

        // Sanitize control characters inside strings
        const code = char.charCodeAt(0);
        if (code < 0x20) {
            // Replace with \n, \r, \t shortcuts where applicable, else \uXXXX
            if (char === "\n") result += "\\n";
            else if (char === "\r") result += "\\r";
            else if (char === "\t") result += "\\t";
            else result += "\\u" + code.toString(16).padStart(4, "0");
        } else {
            result += char;
        }
    }

    return result;
}

function stripMarkdownFences(text: string): string {
    const trimmed = text.trim();
    // Try strict match: fences with newlines
    const fencePattern = /^```[\w-]*\s*[\r\n]+([\s\S]*?)[\r\n]+\s*```\s*$/;
    const match = trimmed.match(fencePattern);
    if (match && match[1] !== undefined) {
        return match[1];
    }
    // Try lenient fallback: strip ``` fences even without proper newlines
    if (trimmed.startsWith("```")) {
        const endIdx = trimmed.lastIndexOf("```");
        if (endIdx > 3) {
            const inner = trimmed.slice(3, endIdx);
            // Strip optional language identifier from opening fence
            const cleaned = inner.replace(/^[\w-]*\s*[\r\n]+/, "").trimEnd();
            if (cleaned) return cleaned;
        }
    }
    return text;
}

function parseJsonObject(text: string): object | null {
    try {
        const parsed = JSON.parse(text);
        return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
}
