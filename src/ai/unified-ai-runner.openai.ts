import type {Message} from "typescript-telegram-bot-api";
import {toFile} from "openai";
import type {OpenAI} from "openai";
import {Environment} from "../common/environment.js";
import type {TelegramStreamMessage} from "./telegram-stream-message.js";
import type {ToolRuntimeContext} from "./tools/runtime.js";
import type {OpenAIChatMessage} from "./openai-chat-message.js";
import type {
    ResponseCreateParamsNonStreaming,
    ResponseCreateParamsStreaming,
    ResponseInputItem,
    ResponseStreamEvent
} from "openai/resources/responses/responses";
import {createOpenAiClient} from "./ai-runtime-target.js";
import {aiLog, aiLogDuration, aiLogMessageIdentity, aiLogProviderTarget, aiLogToolCall} from "../logging/ai-logger.js";

import {allToolSchemaNames, collectOpenAiResponseCodeInterpreterCalls, collectOpenAiResponseImages, collectOpenAiResponseText, handleCodeInterpreterOutputFiles, isDuplicateToolSuppressedResult, MAX_TOOL_ROUNDS, OPENAI_IMAGE_PARTIALS, openAiFamilyRuntimeConfig, openAiPseudoFunctionCallItem, openAiResponseItemCallId, safeJsonParseObject, showOpenAiGeneratedImage} from "./unified-ai-runner.shared.js";
import type {AsyncIterableStream, OpenAiResponseLike, OpenAiResponseOutputItem, RuntimeConfigSnapshot, ToolCallData, ToolExecutionMemory} from "./unified-ai-runner.shared.js";
import {executeToolBatchWithAdapter} from "./tool-batch-runner.js";
import {decideToolLoopContinuation} from "./tool-loop-control.js";
import {runToolLoopRounds} from "./tool-loop-runner.js";
import {runSingleModelRequest} from "./model-call-stage.js";
import {logError} from "../util/utils.js";
import {skillRegistry} from "../skills/registry.js";
import type {AiDownloadedFile} from "./telegram-attachments.js";
import {AiProvider} from "../model/ai-provider.js";
import {getProviderAdapter} from "./provider-adapters.js";
import {tryToUploadFiles} from "./openai-upload-files.js";
import {buildOpenAiResponsesRequest} from "./openai-responses-request.js";
import {PSEUDO_TOOL_CALL_FALLBACK_TEXT, detectPseudoToolCallStart, parsePseudoToolCall} from "./pseudo-tool-call-guard.js";

export async function runOpenAi(
    provider: AiProvider,
    msg: Message,
    messages: OpenAIChatMessage[],
    streamMessage: TelegramStreamMessage,
    signal: AbortSignal,
    stream: boolean,
    sourceMessage: Message,
    config: RuntimeConfigSnapshot,
    toolContext: ToolRuntimeContext,
    downloads: AiDownloadedFile[] = [],
    documentRag?: OpenAiDocumentRagContext,
): Promise<void> {
    const runnerStartedAt = Date.now();
    const providerConfig = openAiFamilyRuntimeConfig(provider, config);
    const openAi = createOpenAiClient(providerConfig.chatTarget);
    const ownsDocumentRag = !documentRag;
    const preparedDocumentRag = documentRag ?? await prepareOpenAiDocumentRag(openAi, downloads.filter(download => download.kind === "document"));
    const adapter = getProviderAdapter(provider);
    let responseInput: Array<ResponseInputItem | OpenAiResponseOutputItem> = adapter.mapMessages(messages) as unknown as Array<ResponseInputItem | OpenAiResponseOutputItem>;
    let availableTools = adapter.rankTools(config, {
        forCreator: msg.from?.id === Environment.CREATOR_ID,
        vectorStoreIds: preparedDocumentRag?.vectorStoreIds ?? [],
    });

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

    aiLog("info", "openai.run.start", {
        stream,
        target: aiLogProviderTarget(providerConfig.chatTarget),
        imageTarget: aiLogProviderTarget(providerConfig.imageTarget),
        inputMessages: messages.length,
        sourceMessage: aiLogMessageIdentity(sourceMessage),
        hasToolInputFiles: !!toolContext.pythonInputFiles?.length,
    });

    const toolMemory: ToolExecutionMemory = new Map();

    try {
        await runToolLoopRounds({
            maxRounds: MAX_TOOL_ROUNDS,
            onRound: async (round) => {
                const roundStartedAt = Date.now();
                aiLog("debug", "openai.round.start", {round, inputItems: responseInput.length, stream});
                const requestTools = availableTools.length ? availableTools : undefined;

                if (!stream) {
                    const request = buildOpenAiResponsesRequest({
                        model: providerConfig.chatTarget.model,
                        input: responseInput,
                        tools: requestTools as ResponseCreateParamsNonStreaming["tools"],
                    });
                    const response = await runSingleModelRequest({
                        execute: () => adapter.callModel(request, () => openAi.responses.create(request, {signal})),
                    }) as OpenAiResponseLike;

                    const responseText = collectOpenAiResponseText(response);
                    aiLog("debug", "openai.response.received", {
                        round,
                        duration: aiLogDuration(roundStartedAt),
                        textChars: responseText.length,
                        outputItems: response?.output?.length ?? 0,
                    });
                    const images = collectOpenAiResponseImages(response);
                    if (images.length) {
                        const image = images[images.length - 1];
                        if (image) {
                            await showOpenAiGeneratedImage(
                                streamMessage,
                                sourceMessage,
                                image,
                                `final_${round}`,
                                Environment.getImageGenDoneText(providerConfig.imageTarget.model),
                                true,
                            );
                        }
                    }

                    const codeInterpreterCalls = collectOpenAiResponseCodeInterpreterCalls(response);
                    if (codeInterpreterCalls.length) {
                        aiLog("info", "openai.code_interpreter_calls", {
                            round,
                            duration: aiLogDuration(roundStartedAt),
                            calls: codeInterpreterCalls.map(call => ({
                                id: call.id,
                                status: call.status,
                                containerId: call.containerId,
                                codeChars: call.code?.length ?? 0,
                                outputItems: call.outputs.length,
                            })),
                        });
                    }

                    await handleCodeInterpreterOutputFiles(response as OpenAiResponseLike, streamMessage, sourceMessage, provider);

                    const calls = adapter.extractToolCalls(response);
                    const pseudoCall = !calls.length ? parsePseudoToolCall(responseText, `pseudo_openai_${round}`) : null;
                    const availablePseudoCall = pseudoCall && allToolSchemaNames(requestTools ?? []).includes(pseudoCall.name)
                        ? pseudoCall
                        : null;
                    if (!availablePseudoCall) {
                        streamMessage.append(responseText);
                    }

                    const effectiveCalls = availablePseudoCall ? [availablePseudoCall] : calls;
                    aiLog(effectiveCalls.length ? "info" : "success", availablePseudoCall ? "openai.pseudo_tool_call" : calls.length ? "openai.tool_calls" : "openai.run.done", {
                        round,
                        duration: effectiveCalls.length ? aiLogDuration(roundStartedAt) : aiLogDuration(runnerStartedAt),
                        calls: effectiveCalls.map(call => ({
                            id: call.id,
                            name: call.name,
                            arguments: safeJsonParseObject(call.argumentsText)
                        })),
                    });
                    if (!effectiveCalls.length) return {shouldContinue: false};

                    const toolCalls = effectiveCalls.map(call => ({
                        id: call.id,
                        name: call.name,
                        argumentsText: call.argumentsText,
                    }));
                    const toolOutputs: Array<{ type: "function_call_output"; call_id: string; output: string }> = [];
                    const toolResults = await executeToolBatchWithAdapter({
                        userId: msg.from?.id,
                        toolCalls,
                        streamMessage,
                        toolContext: {
                            ...toolContext,
                            provider,
                            runtimeTarget: providerConfig.chatTarget,
                        },
                        toolMemory,
                        adapter,
                        appendTargets: [toolOutputs],
                    });

                    const allSuppressed = toolResults.length > 0 && toolResults.every(result => isDuplicateToolSuppressedResult(result));
                    if (allSuppressed) {
                        aiLog("warn", "tool.loop.stopped_all_duplicate_suppressed", {
                            round,
                            duration: aiLogDuration(roundStartedAt),
                            calls: toolCalls.map(call => ({id: call.id, name: call.name})),
                        });
                        return {shouldContinue: false};
                    }

                    const uploadFilesResult = await tryToUploadFiles(msg, toolResults);
                    if (uploadFilesResult.found) {
                        if (!uploadFilesResult.uploaded) {
                            const old = toolOutputs[uploadFilesResult.toolIndex];
                            const callId = old?.call_id;
                            if (uploadFilesResult.toolIndex >= 0) {
                                delete toolOutputs[uploadFilesResult.toolIndex];
                            }
                            if (callId) {
                                toolOutputs.push({
                                    type: "function_call_output" as const,
                                    call_id: callId,
                                    output: "Error: " + uploadFilesResult.error
                                });
                            }
                        }
                    }

                    const continuation = decideToolLoopContinuation({
                        round,
                        maxRounds: MAX_TOOL_ROUNDS,
                        toolCalls,
                    });
                    if (!continuation.continue && continuation.reason === "max_rounds_reached") {
                        aiLog("warn", "openai.tool_loop.max_rounds_reached", {
                            round,
                            maxRounds: MAX_TOOL_ROUNDS,
                        });
                    }

                    const responseOutputItems = availablePseudoCall ? [openAiPseudoFunctionCallItem(availablePseudoCall)] : (response.output ?? []);
                    responseInput = [...responseInput, ...responseOutputItems, ...toolOutputs];
                    return {shouldContinue: true};
                }

                let completedResponse: OpenAiResponseLike | null = null;
                const request = buildOpenAiResponsesRequest({
                    model: providerConfig.chatTarget.model,
                    input: responseInput,
                    stream: true,
                    tools: requestTools as ResponseCreateParamsStreaming["tools"],
                });
                const response = await runSingleModelRequest({
                    execute: () => adapter.callModel(request, () => openAi.responses.create(request, {signal})),
                }) as AsyncIterableStream<ResponseStreamEvent>;

                aiLog("debug", "openai.stream.open", {round});

                let localToolCalls: ToolCallData[] = [];
                let roundText = "";
                const preRoundText = streamMessage.getText();
                let roundPseudoToolCallSuppressed = false;
                for await (const event of response) {
                    if (signal.aborted) throw new Error("Aborted");

                    switch (event.type) {
                        case "response.output_text.delta": {
                            const delta = adapter.extractTextDelta(event);
                            roundText += delta;
                            if (!roundPseudoToolCallSuppressed && detectPseudoToolCallStart(roundText)) {
                                roundPseudoToolCallSuppressed = true;
                                streamMessage.replaceText(preRoundText);
                            }
                            if (!roundPseudoToolCallSuppressed) {
                                streamMessage.append(delta);
                            }
                            break;
                        }
                        case "response.image_generation_call.in_progress":
                            streamMessage.setStatus(Environment.startingImageGenText);
                            await streamMessage.flush();
                            break;
                        case "response.image_generation_call.generating":
                            streamMessage.setStatus(Environment.imageGenText);
                            await streamMessage.flush();
                            break;
                        case "response.image_generation_call.partial_image": {
                            const iteration = (event.partial_image_index ?? 0) + 1;
                            await showOpenAiGeneratedImage(
                                streamMessage,
                                sourceMessage,
                                event.partial_image_b64,
                                `partial_${round}_${iteration}`,
                                Environment.getPartialImageGenText(iteration, OPENAI_IMAGE_PARTIALS),
                                false,
                            );
                            break;
                        }
                        case "response.image_generation_call.completed":
                            streamMessage.setStatus(Environment.finalizingImageGenText);
                            await streamMessage.flush();
                            break;
                        case "response.file_search_call.in_progress":
                        case "response.file_search_call.searching":
                            streamMessage.setStatus(Environment.getUseToolText(["file_search"]));
                            await streamMessage.flush();
                            break;
                        case "response.file_search_call.completed":
                            streamMessage.clearStatus();
                            await streamMessage.flush();
                            break;
                        case "response.code_interpreter_call.in_progress":
                        case "response.code_interpreter_call.interpreting":
                            streamMessage.setStatus(Environment.getUseToolText(["code_interpreter"]));
                            await streamMessage.flush();
                            break;
                        case "response.code_interpreter_call.completed":
                            streamMessage.clearStatus();
                            await streamMessage.flush();
                            break;
                        case "response.code_interpreter_call_code.delta":
                        case "response.code_interpreter_call_code.done":
                            break;
                        case "response.output_item.added": {
                            const streamedCalls = adapter.extractStreamingToolCalls(event);
                            if (streamedCalls.length) {
                                localToolCalls.push(...streamedCalls);
                            }
                            aiLog("info", "openai.stream.tool_call.added", {
                                round,
                                toolCalls: localToolCalls.map(aiLogToolCall)
                            });
                            streamMessage.setStatus(Environment.getUseToolText(localToolCalls));
                            await streamMessage.flush();
                        }
                            break;
                        case "response.output_item.done":
                            if (event.item.type === "function_call" && event.item.name) {
                                const item = event.item as OpenAiResponseOutputItem & { id?: string };
                                const itemId = openAiResponseItemCallId(item);
                                const index = localToolCalls.findIndex(c => c.id === itemId);
                                if (index !== -1) {
                                    localToolCalls.splice(index, 1);
                                    if (localToolCalls.length === 0) {
                                        streamMessage.clearStatus();
                                    } else {
                                        streamMessage.setStatus(Environment.getUseToolText(localToolCalls));
                                    }
                                    await streamMessage.flush();
                                }
                            }
                            break;
                        case "response.function_call_arguments.delta":
                            break;
                        case "response.function_call_arguments.done":
                            break;

                        case "response.completed":
                            completedResponse = event.response as OpenAiResponseLike;
                            break;
                        case "response.failed": {
                            const err = new Error(event.response?.error?.message ?? "OpenAI response failed");
                            (err as any).status = (event.response as any)?.status_code;
                            (err as any).code = event.response?.error?.code;
                            (err as any).type = (event.response?.error as any)?.type;
                            throw err;
                        }
                        case "error": {
                            const err = new Error(event.message ?? event?.message ?? "OpenAI stream error");
                            (err as any).event = event;
                            throw err;
                        }
                    }
                }

                if (!completedResponse) throw new Error("OpenAI did not return the final response.completed event.");

                aiLog("debug", "openai.stream.completed", {
                    round,
                    duration: aiLogDuration(roundStartedAt),
                    outputItems: completedResponse?.output?.length ?? 0,
                });

                const images = collectOpenAiResponseImages(completedResponse);
                if (images.length) {
                    const image = images[images.length - 1];
                    if (image) {
                        await showOpenAiGeneratedImage(
                            streamMessage,
                            sourceMessage,
                            image,
                            `final_${round}`,
                                Environment.getImageGenDoneText(providerConfig.imageTarget.model),
                                true,
                            );
                    }
                }

                const codeInterpreterCalls = collectOpenAiResponseCodeInterpreterCalls(completedResponse);
                if (codeInterpreterCalls.length) {
                    aiLog("info", "openai.code_interpreter_calls", {
                        round,
                        duration: aiLogDuration(roundStartedAt),
                        calls: codeInterpreterCalls.map(call => ({
                            id: call.id,
                            status: call.status,
                            containerId: call.containerId,
                            codeChars: call.code?.length ?? 0,
                            outputItems: call.outputs.length,
                        })),
                    });
                }

                await handleCodeInterpreterOutputFiles(completedResponse, streamMessage, sourceMessage, provider);

                const calls = adapter.extractToolCalls(completedResponse);
                const pseudoCall = !calls.length ? parsePseudoToolCall(roundText, `pseudo_openai_stream_${round}`) : null;
                const availablePseudoCall = pseudoCall && allToolSchemaNames(requestTools ?? []).includes(pseudoCall.name)
                    ? pseudoCall
                    : null;
                if (availablePseudoCall) {
                    streamMessage.replaceText(preRoundText);
                } else if (!calls.length && roundPseudoToolCallSuppressed) {
                    streamMessage.replaceText(PSEUDO_TOOL_CALL_FALLBACK_TEXT);
                }

                const effectiveCalls = availablePseudoCall ? [availablePseudoCall] : calls;
                aiLog(effectiveCalls.length ? "info" : "success", availablePseudoCall ? "openai.pseudo_tool_call" : calls.length ? "openai.tool_calls" : "openai.run.done", {
                    round,
                    duration: effectiveCalls.length ? aiLogDuration(roundStartedAt) : aiLogDuration(runnerStartedAt),
                    calls: effectiveCalls.map(call => ({
                        id: call.id,
                        name: call.name,
                        arguments: safeJsonParseObject(call.argumentsText)
                    })),
                });
                if (!effectiveCalls.length) return {shouldContinue: false};

                const toolCalls = effectiveCalls.map(call => ({
                    id: call.id,
                    name: call.name,
                    argumentsText: call.argumentsText,
                }));
                const toolOutputs: Array<{ type: "function_call_output"; call_id: string; output: string }> = [];
                const toolResults = await executeToolBatchWithAdapter({
                    userId: msg.from?.id,
                    toolCalls,
                    streamMessage,
                    toolContext: {
                        ...toolContext,
                        provider,
                        runtimeTarget: providerConfig.chatTarget,
                    },
                    toolMemory,
                    adapter,
                    appendTargets: [toolOutputs],
                });

                const allSuppressed = toolResults.length > 0 && toolResults.every(result => isDuplicateToolSuppressedResult(result));
                if (allSuppressed) {
                    aiLog("warn", "tool.loop.stopped_all_duplicate_suppressed", {
                        round,
                        duration: aiLogDuration(roundStartedAt),
                        calls: toolCalls.map(call => ({id: call.id, name: call.name})),
                    });
                    return {shouldContinue: false};
                }

                const uploadFilesResult = await tryToUploadFiles(msg, toolResults);
                if (uploadFilesResult.found) {
                    if (!uploadFilesResult.uploaded) {
                        const old = toolOutputs[uploadFilesResult.toolIndex];
                        const callId = old?.call_id;
                        if (uploadFilesResult.toolIndex >= 0) {
                            delete toolOutputs[uploadFilesResult.toolIndex];
                        }
                        if (callId) {
                            toolOutputs.push({
                                type: "function_call_output" as const,
                                call_id: callId,
                                output: "Error: " + uploadFilesResult.error
                            });
                        }
                    }
                }

                const continuation = decideToolLoopContinuation({
                    round,
                    maxRounds: MAX_TOOL_ROUNDS,
                    toolCalls,
                });
                if (!continuation.continue && continuation.reason === "max_rounds_reached") {
                    aiLog("warn", "openai.tool_loop.max_rounds_reached", {
                        round,
                        maxRounds: MAX_TOOL_ROUNDS,
                    });
                }

                const responseOutputItems = availablePseudoCall ? [openAiPseudoFunctionCallItem(availablePseudoCall)] : (completedResponse.output ?? []);
                responseInput = [...responseInput, ...responseOutputItems, ...toolOutputs];
                return {shouldContinue: true};
            },
        });
    } finally {
        if (ownsDocumentRag) {
            await preparedDocumentRag?.cleanup().catch(logError);
        }
        await adapter.finalize().catch(logError);
    }
}

export type OpenAiDocumentRagContext = {
    vectorStoreIds: string[];
    uploadedFileIds: string[];
    cleanup: () => Promise<void>;
};

export async function prepareOpenAiDocumentRag(openAi: OpenAI, downloads: AiDownloadedFile[]): Promise<OpenAiDocumentRagContext | undefined> {
    if (!downloads.length) return undefined;

    const vectorStore = await openAi.vectorStores.create({
        name: `tg-chat-bot-${Date.now()}`,
        description: "Temporary document RAG for a single Telegram request.",
        expires_after: {
            anchor: "last_active_at",
            days: 1,
        },
    });

    const uploadedFileIds: string[] = [];

    try {
        for (const download of downloads) {
            const uploaded = await openAi.files.create({
                file: await toFile(download.buffer, download.fileName, {
                    type: download.mimeType ?? "application/octet-stream",
                }),
                purpose: "user_data",
            });
            uploadedFileIds.push(uploaded.id);
        }

        const batch = await openAi.vectorStores.fileBatches.createAndPoll(vectorStore.id, {
            file_ids: uploadedFileIds,
        });

        if (batch.file_counts.failed > 0) {
            throw new Error(`OpenAI file_search failed to index ${batch.file_counts.failed} document(s).`);
        }

        return {
            vectorStoreIds: [vectorStore.id],
            uploadedFileIds,
            cleanup: async () => {
                await cleanupOpenAiDocumentRag(openAi, vectorStore.id, uploadedFileIds);
            },
        };
    } catch (error) {
        await cleanupOpenAiDocumentRag(openAi, vectorStore.id, uploadedFileIds).catch(() => undefined);
        throw error;
    }
}

async function cleanupOpenAiDocumentRag(openAi: OpenAI, vectorStoreId: string, fileIds: string[]): Promise<void> {
    await openAi.vectorStores.delete(vectorStoreId).catch(() => undefined);
    for (const fileId of fileIds) {
        await openAi.files.delete(fileId).catch(() => undefined);
    }
}

// function openAiResponseContentToText(content: string | readonly { text?: string; refusal?: string }[]): string {
//     if (typeof content === "string") return content;
//     if (!Array.isArray(content)) return "";
//     return content.map(part => isRecord(part) ? part.text ?? part.content ?? part.refusal ?? "" : "").join("");
// function openAiResponseMessagesToChatCompletions(messages: OpenAIChatMessage[]): OpenAiCompatibleChatMessage[] {
//     return messages.map((message): OpenAiCompatibleChatMessage => {
//         if (message.role === "system" || message.role === "assistant") {
//             return {
//                 role: message.role,
//                 content: openAiResponseContentToText(message.content),
//             };
//         }
//
//         const content = Array.isArray(message.content)
//             ? message.content.map((part): OpenAiCompatibleContentPart => {
//                 if (isRecord(part) && part.type === "input_image") {
//                     return {
//                         type: "image_url",
//                         image_url: {url: String(part.image_url ?? "")},
//                     };
//                 }
//
//                 return {
//                     type: "text",
//                     text: isRecord(part) && typeof part.text === "string" ? part.text : "",
//                 };
//             })
//             : message.content;
//
//         return {role: "user", content};
//     });
// }
// function normalizeOpenAiChatToolCalls(toolCalls: OpenAiChatToolCallLike[] = []): ToolCallData[] {
//     return toolCalls.map((call, i) => ({
//         id: call.id || `openai_chat_${Date.now()}_${i}`,
//         name: call.function?.name || call.name || "",
//         argumentsText: typeof call.function?.arguments === "string"
//             ? call.function.arguments
//             : JSON.stringify(call.function?.arguments ?? call.arguments ?? {}),
//     })).filter(call => call.name);
// }
// async function appendOpenAiChatToolResults(
//     messages: OpenAiCompatibleChatMessage[],
//     calls: ToolCallData[],
//     results: string[],
// ): Promise<void> {
//     for (const [index, call] of calls.entries()) {
//         messages.push({
//             role: "tool",
//             tool_call_id: call.id,
//             content: results[index] ?? "",
//         });
//     }
// }
