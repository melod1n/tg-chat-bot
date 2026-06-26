import {Environment} from "../common/environment.js";
import type {TelegramStreamMessage} from "./telegram-stream-message.js";
import type {ToolRuntimeContext} from "./tools/runtime.js";
import type {MistralChatMessage} from "./mistral-chat-message.js";
import {createMistralClient} from "./ai-runtime-target.js";
import {aiLog, aiLogDuration, aiLogProviderTarget, aiLogToolCall} from "../logging/ai-logger.js";
import {AiProvider} from "../model/ai-provider.js";
import {getProviderAdapter} from "./provider-adapters.js";

import {allToolSchemaNames, MAX_TOOL_ROUNDS, roundStatus, StreamingToolCallAccumulator} from "./unified-ai-runner.shared.js";
import type {MistralDocumentReference, RuntimeConfigSnapshot, ToolCallData, ToolExecutionMemory} from "./unified-ai-runner.shared.js";
import {executeToolBatchWithAdapter} from "./tool-batch-runner.js";
import {decideToolLoopContinuation} from "./tool-loop-control.js";
import {runToolLoopRounds} from "./tool-loop-runner.js";
import {runSingleModelRequest} from "./model-call-stage.js";
import type {Message} from "typescript-telegram-bot-api";
import {skillRegistry} from "../skills/registry.js";
import {PSEUDO_TOOL_CALL_FALLBACK_TEXT, detectPseudoToolCallStart, parsePseudoToolCall} from "./pseudo-tool-call-guard.js";

export async function runMistral(
    msg: Message,
    messages: MistralChatMessage[],
    documents: MistralDocumentReference[],
    streamMessage: TelegramStreamMessage,
    signal: AbortSignal,
    stream: boolean,
    firstRoundStatus: string,
    config: RuntimeConfigSnapshot,
    toolContext: ToolRuntimeContext,
): Promise<void> {
    const runnerStartedAt = Date.now();
    const mistralAi = createMistralClient(config.mistralChatTarget);
    const adapter = getProviderAdapter(AiProvider.MISTRAL);
    let availableTools = adapter.rankTools(config, {forCreator: msg.from?.id === Environment.CREATOR_ID});

    // Filter out skill-gated tools not matched by active skills
    const activeSkillTools = toolContext.activeSkillToolNames;
    const gatedToolNames = skillRegistry.getGatedToolNames();
    if (gatedToolNames.size > 0 && activeSkillTools) {
        const activeSet = new Set(activeSkillTools);
        availableTools = availableTools.filter(tool => {
            const names = allToolSchemaNames([tool]);
            const isGated = names.some(name => gatedToolNames.has(name));
            if (!isGated) return true;
            return names.some(name => activeSet.has(name));
        });
    }
    const requestMessages = adapter.mapMessages([...messages]) as unknown as MistralChatMessage[];
    aiLog("info", "mistral.run.start", {
        stream,
        target: aiLogProviderTarget(config.mistralChatTarget),
        inputMessages: messages.length,
        documents: documents.length,
        hasToolInputFiles: !!toolContext.pythonInputFiles?.length,
    });

    const toolMemory: ToolExecutionMemory = new Map();
    try {
        await runToolLoopRounds({
            maxRounds: MAX_TOOL_ROUNDS,
            onRound: async (round) => {
            const roundStartedAt = Date.now();
            aiLog("debug", "mistral.round.start", {round, messages: messages.length, stream});
            if (signal.aborted) throw new Error("Aborted");

            const filteredTools = availableTools;
            const requestTools = filteredTools.length ? filteredTools : undefined;

            streamMessage.setStatus(roundStatus(round, firstRoundStatus) ?? "");
            await streamMessage.flush();

            if (!stream) {
                const request = {
                    model: config.mistralChatTarget.model,
                    messages: requestMessages,
                    tools: requestTools,
                    documents: documents
                } as Parameters<typeof mistralAi.chat.complete>[0];
                const response = await runSingleModelRequest({
                    execute: () => adapter.callModel(request, () => mistralAi.chat.complete(request, {signal})),
                });
                const message = response.choices?.[0]?.message;
                const text = typeof message?.content === "string" ? message.content : JSON.stringify(message?.content ?? "");
                const calls = adapter.extractToolCalls(message);
                const pseudoCall = !calls.length ? parsePseudoToolCall(text, `pseudo_mistral_${round}`) : null;
                const availablePseudoCall = pseudoCall && allToolSchemaNames(requestTools ?? []).includes(pseudoCall.name)
                    ? pseudoCall
                    : null;
                if (!availablePseudoCall) {
                    streamMessage.append(text);
                }

                const effectiveCalls = availablePseudoCall ? [availablePseudoCall] : calls;
                aiLog(effectiveCalls.length ? "info" : "success", availablePseudoCall ? "mistral.pseudo_tool_call" : calls.length ? "mistral.tool_calls" : "mistral.run.done", {
                    round,
                    duration: effectiveCalls.length ? aiLogDuration(roundStartedAt) : aiLogDuration(runnerStartedAt),
                    textChars: text.length,
                    calls: effectiveCalls.map(aiLogToolCall),
                });
                if (!effectiveCalls.length) return {shouldContinue: false};
                messages.push({
                    role: "assistant",
                    content: availablePseudoCall ? "" : text,
                    toolCalls: effectiveCalls.map(call => ({
                        id: call.id,
                        function: {name: call.name, arguments: call.argumentsText},
                    })),
                });
                requestMessages.push({
                    role: "assistant",
                    content: availablePseudoCall ? "" : text,
                    toolCalls: effectiveCalls.map(call => ({
                        id: call.id,
                        function: {name: call.name, arguments: call.argumentsText},
                    })),
                });
                await executeToolBatchWithAdapter({
                    userId: msg.from?.id,
                    toolCalls: effectiveCalls,
                    streamMessage,
                    toolContext: {
                        ...toolContext,
                        provider: AiProvider.MISTRAL,
                        runtimeTarget: config.mistralChatTarget,
                    },
                    toolMemory,
                    adapter,
                    appendTargets: [messages, requestMessages],
                });
                const continuation = decideToolLoopContinuation({
                    round,
                    maxRounds: MAX_TOOL_ROUNDS,
                    toolCalls: effectiveCalls,
                });
                if (!continuation.continue && continuation.reason === "max_rounds_reached") {
                    aiLog("warn", "mistral.tool_loop.max_rounds_reached", {
                        round,
                        maxRounds: MAX_TOOL_ROUNDS,
                    });
                }
                return {shouldContinue: true};
            }

            const request = {
                model: config.mistralChatTarget.model,
                messages: requestMessages,
                tools: requestTools,
                documents: documents
            } as Parameters<typeof mistralAi.chat.stream>[0];
            const streamResponse = await runSingleModelRequest({
                execute: () => adapter.callModel(request, () => mistralAi.chat.stream(request, {signal})),
            });
            aiLog("debug", "mistral.stream.open", {round});
            let calls: ToolCallData[] = [];
            const preRoundText = streamMessage.getText();
            const roundTextStart = preRoundText.length;
            let rawRoundText = "";
            let roundPseudoToolCallSuppressed = false;
            const toolCallAccumulator = new StreamingToolCallAccumulator("mistral_stream", round);

            for await (const event of streamResponse) {
                if (signal.aborted) throw new Error("Aborted");

                const choice = event.data?.choices?.[0];
                const delta = choice?.delta;
                const mistralDelta = delta;
                const textDelta = adapter.extractTextDelta(mistralDelta);
                rawRoundText += textDelta;
                if (!roundPseudoToolCallSuppressed && detectPseudoToolCallStart(rawRoundText)) {
                    roundPseudoToolCallSuppressed = true;
                    streamMessage.replaceText(preRoundText);
                }
                if (!roundPseudoToolCallSuppressed) {
                    streamMessage.append(textDelta);
                }

                const rawDeltaCalls = adapter.extractStreamingToolCalls(mistralDelta);
                if (rawDeltaCalls.length) {
                    calls = toolCallAccumulator.add(rawDeltaCalls);
                    streamMessage.setStatus(Environment.getUseToolText(calls));
                    await streamMessage.flush();
                }
            }
            let availablePseudoCall: ToolCallData | null = null;
            if (!calls.length) {
                const pseudoCall = parsePseudoToolCall(rawRoundText, `pseudo_mistral_stream_${round}`);
                availablePseudoCall = pseudoCall && allToolSchemaNames(requestTools ?? []).includes(pseudoCall.name)
                    ? pseudoCall
                    : null;
                if (availablePseudoCall) {
                    streamMessage.replaceText(preRoundText);
                    calls = [availablePseudoCall];
                } else if (roundPseudoToolCallSuppressed) {
                    streamMessage.replaceText(PSEUDO_TOOL_CALL_FALLBACK_TEXT);
                }
            }

            aiLog(calls.length ? "info" : "success", availablePseudoCall ? "mistral.pseudo_tool_call" : calls.length ? "mistral.tool_calls" : "mistral.run.done", {
                round,
                duration: calls.length ? aiLogDuration(roundStartedAt) : aiLogDuration(runnerStartedAt),
                textChars: rawRoundText.length,
                calls: calls.map(aiLogToolCall),
            });
            if (!calls.length) return {shouldContinue: false};
            const roundText = availablePseudoCall ? "" : streamMessage.getText().slice(roundTextStart);
            messages.push({
                role: "assistant",
                content: roundText,
                toolCalls: calls.map(c => ({id: c.id, function: {name: c.name, arguments: c.argumentsText}}))
            });
            requestMessages.push({
                role: "assistant",
                content: roundText,
                toolCalls: calls.map(c => ({id: c.id, function: {name: c.name, arguments: c.argumentsText}}))
            });
            await executeToolBatchWithAdapter({
                userId: msg.from?.id,
                toolCalls: calls,
                streamMessage,
                toolContext: {
                    ...toolContext,
                    provider: AiProvider.MISTRAL,
                    runtimeTarget: config.mistralChatTarget,
                },
                toolMemory,
                adapter,
                appendTargets: [messages, requestMessages],
            });
            const continuation = decideToolLoopContinuation({
                round,
                maxRounds: MAX_TOOL_ROUNDS,
                toolCalls: calls,
            });
                if (!continuation.continue && continuation.reason === "max_rounds_reached") {
                    aiLog("warn", "mistral.tool_loop.max_rounds_reached", {
                        round,
                        maxRounds: MAX_TOOL_ROUNDS,
                    });
                }
                return {shouldContinue: true};
        },
        });
    } finally {
        await adapter.finalize().catch(() => undefined);
    }
}
