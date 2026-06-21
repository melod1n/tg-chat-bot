import path from "node:path";
import {mkdir, readFile, rename, rm, writeFile} from "node:fs/promises";
import {AiProvider} from "../../model/ai-provider.js";
import {Environment} from "../../common/environment.js";
import {createMistralClient, createOllamaClient, createOpenAiClient, resolveOptionalAiRuntimeTarget} from "../ai-runtime-target.js";
import type {AiRuntimeTarget} from "../ai-runtime-target.js";
import type {AiJsonObject, AiTool} from "../tool-types.js";
import {toolsLogger} from "./tool-logger.js";
import {asNonEmptyString} from "./utils.js";

const logger = toolsLogger.child("user-memory");

function memoryDir(): string {
    return path.join(Environment.DATA_PATH, "memory");
}

export const USER_MEMORY_MAX_CHARS = 1000;

export type MemoryScope = "user" | "system";
export type MemoryAction = "add" | "replace" | "remove";

export type MemoryRuntimeContext = {
    provider?: AiProvider;
    runtimeTarget?: AiRuntimeTarget;
};

export type MemoryOperationResult =
    | { success: true; scope: MemoryScope; filePath: string; content: string; chars: number; compressed: boolean }
    | { success: false; scope: MemoryScope; error: string };

type CompressionRunResult = {
    content: string;
};

export type MemoryCompressionRunner = (params: {
    target: AiRuntimeTarget;
    scope: MemoryScope;
    currentText: string;
    limit: number;
}) => Promise<string>;

function extractMistralText(content: unknown): string {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";

    return content
        .map(part => {
            if (typeof part === "string") return part;
            if (part && typeof part === "object" && "text" in part && typeof (part as {
                text?: unknown
            }).text === "string") {
                return (part as { text: string }).text;
            }
            return "";
        })
        .join("");
}

export const MANAGE_MEMORY_NAME = "manage_memory";

export const manageMemoryTool: AiTool = {
    type: "function",
    function: {
        name: MANAGE_MEMORY_NAME,
        description: "Manage persistent per-user memory. user.md stores facts about the user. system.md stores facts/instructions about the assistant. All files kept at or below 1000 characters.",
        parameters: {
            type: "object",
            properties: {
                action: {
                    type: "string",
                    enum: ["read", "add", "remove", "replace", "delete"],
                    description: "Action: read=view current memory, add=append new fact, remove=delete a specific fragment, replace=overwrite entire file, delete=remove file entirely."
                },
                scope: {
                    type: "string",
                    enum: ["user", "system"],
                    description: "Memory scope: user=user.md (facts about the user), system=system.md (facts/instructions about the assistant)."
                },
                content: {
                    type: "string",
                    description: "Text content. Required for add (new fact to append), remove (exact fragment to delete), replace (new full content). Not needed for read or delete."
                }
            },
            required: ["action", "scope"]
        }
    }
};

export async function executeManageMemory(args: AiJsonObject & { userId?: number }, context?: MemoryRuntimeContext): Promise<MemoryOperationResult> {
    const userId = typeof args?.userId === "number" ? args.userId : undefined;
    if (!userId) return { success: false, scope: "user", error: "Missing userId" };

    const action = asNonEmptyString(args?.action);
    const scope = asNonEmptyString(args?.scope) as MemoryScope | undefined;
    if (!scope || (scope !== "user" && scope !== "system")) {
        return { success: false, scope: "user", error: `Invalid scope: ${scope}. Use "user" or "system".` };
    }

    switch (action) {
        case "read":
            return readUserMemory(userId, scope);
        case "delete":
            return deleteUserMemory(userId, scope);
        case "add":
        case "remove":
        case "replace":
            return updateUserMemory({
                userId,
                scope,
                action: action as MemoryAction,
                content: typeof args?.content === "string" ? args.content : undefined,
                context,
            });
        default:
            return { success: false, scope, error: `Unknown action: ${action}. Valid: read, add, remove, replace, delete.` };
    }
}

export const manageMemoryToolPrompt = [
    "Use `manage_memory` to manage persistent per-user memory.",
    "- `action: \"read\", scope: \"user\"|\"system\"` — view current memory file.",
    "- `action: \"add\", scope: \"user\"|\"system\", content: \"...\"` — append a new fact.",
    "- `action: \"remove\", scope: \"user\"|\"system\", content: \"exact text\"` — delete a specific fragment.",
    "- `action: \"replace\", scope: \"user\"|\"system\", content: \"...\"` — overwrite entire file.",
    "- `action: \"delete\", scope: \"user\"|\"system\"` — remove the file entirely.",
    "- `user.md` stores durable facts about the user.",
    "- `system.md` stores durable facts/instructions about the assistant.",
    "- Keep each file at or below 1000 characters.",
].join("\n");

function normalizeUserId(userId: number): number | null {
    return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}

function normalizeMemoryText(value: string): string {
    return value.replaceAll("\r\n", "\n");
}

function getMemoryUserDir(userId: number): string {
    return path.join(memoryDir(), String(userId));
}

export function getMemoryFilePath(userId: number, scope: MemoryScope): string {
    return path.join(getMemoryUserDir(userId), `${scope}.md`);
}

async function ensureMemoryDir(userId: number): Promise<string> {
    const dir = getMemoryUserDir(userId);
    await mkdir(dir, {recursive: true});
    return dir;
}

async function readMemoryFile(userId: number, scope: MemoryScope): Promise<string> {
    const filePath = getMemoryFilePath(userId, scope);
    try {
        return normalizeMemoryText(await readFile(filePath, "utf-8"));
    } catch (error) {
        if (error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT") {
            return "";
        }

        throw error;
    }
}

async function writeMemoryFile(userId: number, scope: MemoryScope, content: string): Promise<string> {
    const normalized = normalizeMemoryText(content);
    const filePath = getMemoryFilePath(userId, scope);
    await ensureMemoryDir(userId);

    const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    await writeFile(tempPath, normalized, "utf-8");
    await rename(tempPath, filePath);
    return filePath;
}

function trimToLimit(content: string, limit = USER_MEMORY_MAX_CHARS): string {
    if (content.length <= limit) return content;
    return content.slice(0, limit).trimEnd();
}

function stripCodeFences(content: string): string {
    const trimmed = content.trim();
    const fenced = trimmed.match(/^```(?:markdown|md)?\s*([\s\S]*?)\s*```$/i);
    if (fenced?.[1]) return fenced[1].trim();
    return trimmed;
}

function sameTarget(left: AiRuntimeTarget | undefined, right: AiRuntimeTarget | undefined): boolean {
    if (!left || !right) return false;
    return left.provider === right.provider
        && left.model === right.model
        && (left.baseUrl ?? "") === (right.baseUrl ?? "")
        && (left.apiKey ?? "") === (right.apiKey ?? "");
}

async function compressWithTarget(params: {
    target: AiRuntimeTarget;
    scope: MemoryScope;
    currentText: string;
    limit: number;
}): Promise<CompressionRunResult> {
    const {target, scope, currentText, limit} = params;

    const systemPrompt = [
        "You compress persistent memory for a chat bot.",
        "Return only the rewritten Markdown text.",
        "Preserve important facts, preferences, identities, instructions, and durable context.",
        "Remove noise, duplication, stale details, and low-value filler.",
        `Keep the result at or below ${limit} characters.`,
        "Do not add explanations, bullet labels, or code fences.",
    ].join("\n");

    const userPrompt = [
        `Memory scope: ${scope}`,
        `Character limit: ${limit}`,
        "Current memory:",
        currentText.trim() || "(empty)",
        "",
        "Rewrite it as compact Markdown only.",
    ].join("\n");

    logger.info("compress.start", {provider: target.provider, model: target.model, scope, chars: currentText.length});

    switch (target.provider) {
        case AiProvider.OPENAI:
        case AiProvider.OPENAI_COMPATIBLE: {
            const client = createOpenAiClient(target);
            const response = await client.chat.completions.create({
                model: target.model,
                temperature: 0,
                messages: [
                    {role: "system", content: systemPrompt},
                    {role: "user", content: userPrompt},
                ],
            });
            const text = response.choices[0]?.message?.content ?? "";
            return {content: stripCodeFences(text)};
        }
        case AiProvider.MISTRAL: {
            const client = createMistralClient(target);
            const response = await client.chat.complete({
                model: target.model,
                temperature: 0,
                messages: [
                    {role: "system", content: systemPrompt},
                    {role: "user", content: userPrompt},
                ],
            } as Parameters<typeof client.chat.complete>[0]);
            const text = extractMistralText(response.choices?.[0]?.message?.content);
            return {content: stripCodeFences(text)};
        }
        case AiProvider.OLLAMA: {
            const client = createOllamaClient(target);
            const response = await client.chat({
                model: target.model,
                stream: false,
                options: {temperature: 0},
                messages: [
                    {role: "system", content: systemPrompt},
                    {role: "user", content: userPrompt},
                ],
            });
            const text = typeof response.message?.content === "string" ? response.message.content : "";
            return {content: stripCodeFences(text)};
        }
    }
}

export async function compressMemoryWithFallback(params: {
    provider?: AiProvider;
    currentTarget?: AiRuntimeTarget;
    scope: MemoryScope;
    currentText: string;
    limit?: number;
}, runner: MemoryCompressionRunner = async (input) => (await compressWithTarget(input)).content): Promise<{
    content: string;
    compressed: boolean;
    usedTarget?: AiRuntimeTarget
}> {
    const limit = params.limit ?? USER_MEMORY_MAX_CHARS;
    const trimmed = normalizeMemoryText(params.currentText);
    if (trimmed.length <= limit) {
        return {content: trimmed, compressed: false};
    }

    const explicitTarget = params.provider ? resolveOptionalAiRuntimeTarget(params.provider, "memoryCompress") : undefined;
    const targets = [explicitTarget, params.currentTarget].filter((target, index, list): target is AiRuntimeTarget => !!target && list.findIndex(item => sameTarget(item, target)) === index);

    for (const target of targets) {
        try {
            const content = trimToLimit(await runner({
                target,
                scope: params.scope,
                currentText: trimmed,
                limit
            }), limit);
            if (content.length <= limit) {
                return {content, compressed: true, usedTarget: target};
            }
        } catch (error) {
            logger.warn("compress.failed", {
                provider: params.provider,
                scope: params.scope,
                target: target.model,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }

    return {content: trimToLimit(trimmed, limit), compressed: true};
}

async function compressMemoryIfNeeded(params: {
    userId: number;
    scope: MemoryScope;
    content: string;
    context?: MemoryRuntimeContext;
    limit?: number;
}): Promise<{ content: string; compressed: boolean }> {
    const {scope, context, limit = USER_MEMORY_MAX_CHARS} = params;
    const result = await compressMemoryWithFallback({
        provider: context?.provider,
        currentTarget: context?.runtimeTarget,
        scope,
        currentText: params.content,
        limit,
    });

    if (!result.compressed) {
        return result;
    }

    if (result.content.length > limit) {
        return {content: trimToLimit(result.content, limit), compressed: true};
    }

    return {content: result.content, compressed: true};
}

async function finalizeMemoryWrite(params: {
    userId: number;
    scope: MemoryScope;
    content: string;
    context?: MemoryRuntimeContext;
}): Promise<{ filePath: string; content: string; compressed: boolean }> {
    const {userId, scope, context} = params;
    const compressed = await compressMemoryIfNeeded({userId, scope, content: params.content, context});
    const filePath = await writeMemoryFile(userId, scope, compressed.content);
    return {filePath, content: compressed.content, compressed: compressed.compressed};
}


export async function buildUserMemoryPrompt(userId: number | undefined | null): Promise<string | undefined> {
    const normalizedUserId = typeof userId === "number" ? normalizeUserId(userId) : null;
    if (!normalizedUserId) return undefined;

    const [userMemoryResult, systemMemoryResult] = await Promise.all([
        readUserMemory(normalizedUserId, "user"),
        readUserMemory(normalizedUserId, "system"),
    ]);

    const userMemory = userMemoryResult.success ? userMemoryResult.content : "";
    const systemMemory = systemMemoryResult.success ? systemMemoryResult.content : "";

    const blocks: string[] = [];
    if (systemMemory.trim()) {
        blocks.push([
            "## Assistant memory (system.md)",
            "This is information about the assistant and its behavior.",
            systemMemory.trim(),
        ].join("\n"));
    }
    if (userMemory.trim()) {
        blocks.push([
            "## User memory (user.md)",
            "This is information about the user.",
            userMemory.trim(),
        ].join("\n"));
    }

    return blocks.length ? blocks.join("\n\n") : undefined;
}

export async function readUserMemory(userId: number, scope: MemoryScope): Promise<MemoryOperationResult> {
    const normalizedUserId = normalizeUserId(userId);
    if (!normalizedUserId) {
        return {success: false, scope, error: "Invalid userId"};
    }

    try {
        const content = await readMemoryFile(normalizedUserId, scope);
        return {
            success: true,
            scope,
            filePath: getMemoryFilePath(normalizedUserId, scope),
            content,
            chars: content.length,
            compressed: false,
        };
    } catch (error) {
        return {success: false, scope, error: error instanceof Error ? error.message : String(error)};
    }
}

export async function updateUserMemory(args: {
    userId: number;
    scope: MemoryScope;
    action: MemoryAction;
    content?: string;
    context?: MemoryRuntimeContext;
}): Promise<MemoryOperationResult> {
    const normalizedUserId = normalizeUserId(args.userId);
    if (!normalizedUserId) {
        return {success: false, scope: args.scope, error: "Invalid userId"};
    }

    try {
        const current = await readMemoryFile(normalizedUserId, args.scope);
        let next = current;

        switch (args.action) {
            case "add": {
                const content = normalizeMemoryText(asNonEmptyString(args.content) ?? "");
                if (!content.trim()) {
                    return {success: false, scope: args.scope, error: "No content provided"};
                }
                next = [current.trimEnd(), content.trim()].filter(Boolean).join(current.trim() ? "\n\n" : "");
                break;
            }
            case "replace": {
                const content = normalizeMemoryText(asNonEmptyString(args.content) ?? "");
                next = content;
                break;
            }
            case "remove": {
                const needle = normalizeMemoryText(asNonEmptyString(args.content) ?? "");
                if (!needle.trim()) {
                    return {success: false, scope: args.scope, error: "No text to remove provided"};
                }
                if (!current.includes(needle)) {
                    return {success: false, scope: args.scope, error: "Text not found in memory"};
                }
                next = current.split(needle).join("").trim();
                break;
            }
        }

        const finalized = await finalizeMemoryWrite({
            userId: normalizedUserId,
            scope: args.scope,
            content: next,
            context: args.context
        });
        logger.debug("write.done", {
            userId: normalizedUserId,
            scope: args.scope,
            chars: finalized.content.length,
            compressed: finalized.compressed,
            filePath: finalized.filePath,
        });

        return {
            success: true,
            scope: args.scope,
            filePath: finalized.filePath,
            content: finalized.content,
            chars: finalized.content.length,
            compressed: finalized.compressed,
        };
    } catch (error) {
        return {success: false, scope: args.scope, error: error instanceof Error ? error.message : String(error)};
    }
}

export async function deleteUserMemory(userId: number, scope: MemoryScope): Promise<MemoryOperationResult> {
    const normalizedUserId = normalizeUserId(userId);
    if (!normalizedUserId) {
        return {success: false, scope, error: "Invalid userId"};
    }

    const filePath = getMemoryFilePath(normalizedUserId, scope);
    try {
        await rm(filePath, {force: true});
        return {success: true, scope, filePath, content: "", chars: 0, compressed: false};
    } catch (error) {
        return {success: false, scope, error: error instanceof Error ? error.message : String(error)};
    }
}
