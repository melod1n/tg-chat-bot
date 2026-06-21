import {getToolHandlers} from "./registry.js";
import {normalizeToolArguments} from "./utils.js";
import {MANAGE_MEMORY_NAME} from "./user-memory.js";
import type {MemoryRuntimeContext} from "./user-memory.js";
import {PYTHON_INTERPRETER_TOOL_NAME} from "./python-interpretator.js";
import type {PythonInterpreterInputFile} from "./python-interpretator.js";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject, AiJsonValue} from "../tool-types.js";
import type {AiRuntimeTarget} from "../ai-runtime-target.js";
import type {AiProvider} from "../../model/ai-provider.js";

const logger = toolsLogger.child("runtime");

export type ToolRuntimeContext = {
    pythonInputFiles?: PythonInterpreterInputFile[];
    provider?: AiProvider;
    runtimeTarget?: AiRuntimeTarget;
    /** Tools gated by active skills matching the current request's triggers. */
    activeSkillToolNames?: string[];
} & MemoryRuntimeContext;

function stringifyToolResult(result: AiJsonValue): string {
    if (typeof result === "string") return result;
    return JSON.stringify(result, null, 2);
}

function attachRuntimeContext(name: string, args: AiJsonObject, context: ToolRuntimeContext): AiJsonObject {
    if (name === PYTHON_INTERPRETER_TOOL_NAME) {
        return {
            ...args,
            __runtimeContext: {
                pythonInputFiles: context.pythonInputFiles,
            },
        };
    }

    if (name === MANAGE_MEMORY_NAME) {
        return {
            ...args,
            __runtimeContext: {
                provider: context.provider,
                runtimeTarget: context.runtimeTarget,
            },
        };
    }

    return args;
}

export async function executeToolCall(
    userId: number | undefined | null,
    name: string,
    args?: string | AiJsonObject,
    context: ToolRuntimeContext = {},
): Promise<string> {
    const startedAt = Date.now();
    const handler = getToolHandlers()[name];
    logger.info("execute.start", {name, args});

    if (!handler) {
        return stringifyToolResult({
            error: `Unknown tool: ${name}`,
        });
    }

    try {
        const arguments1 = attachRuntimeContext(name, normalizeToolArguments(args, userId), context);
        const result = await handler(arguments1, context);
        const s = stringifyToolResult(result);
        logger.debug("execute.done", {name, chars: s.length, duration: logger.duration(startedAt)});
        return s;
    } catch (error) {
        logger.error("execute.failed", {name, duration: logger.duration(startedAt), error: error instanceof Error ? error : String(error)});
        return stringifyToolResult({
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
