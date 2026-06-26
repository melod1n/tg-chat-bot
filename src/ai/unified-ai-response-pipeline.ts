import {AiProvider} from "../model/ai-provider.js";
import {isOpenAiFamilyProvider} from "../model/ai-provider.js";
import {Environment} from "../common/environment.js";
import {ifTrue, logError} from "../util/utils.js";
import {UserRequestPipeline} from "./user-request-pipeline/pipeline.js";
import type {UserRequestPipelineState, UserRequestPipelineStage} from "./user-request-pipeline/types.js";
import type {PipelineStageName} from "./user-request-pipeline/types.js";
import {getProviderAdapter} from "./provider-adapters.js";
import {skillRegistry} from "../skills/registry.js";
import type {AiDownloadedFile} from "./telegram-attachments.js";
import type {TelegramStreamMessage} from "./telegram-stream-message.js";
import type {PreparedUnifiedAiRequest} from "./unified-ai-request-pipeline.js";
import type {OpenAIChatMessage} from "./openai-chat-message.js";
import type {MistralChatMessage} from "./mistral-chat-message.js";
import type {ChatMessage} from "./chat-messages-types.js";
import {allToolSchemaNames, providerName, snapshotModel} from "./unified-ai-runner.shared.js";
import type {RuntimeConfigSnapshot, UnifiedRunOptions} from "./unified-ai-runner.shared.js";
import {runOpenAi} from "./unified-ai-runner.openai.js";
import {runOpenAiCompatible} from "./unified-ai-runner.openai-compatible.js";
import {runOllama} from "./unified-ai-runner.ollama.js";
import {runMistral} from "./unified-ai-runner.mistral.js";
import {summarizeModelOutput} from "./response-model-output.js";
import {summarizeToolLoop} from "./tool-loop-summary.js";
import {persistToolLoopSummaryArtifactAttachment} from "./tool-loop-artifact-store.js";
import {PipelineFallbackNotifier} from "./user-request-pipeline/fallback-notifier.js";
import {buildToolRankFallbackTargetDetails} from "./user-request-pipeline/fallback-target-details.js";
import {
    sendSpeechChatAction,
    sendSynthesizedSpeech,
    speechToOutputAttachmentRecord,
    synthesizeSpeech
} from "./text-to-speech.js";
import {persistFinalTextArtifactAttachment} from "./final-response-artifact-store.js";
import {aiLog, aiLogDuration} from "../logging/ai-logger.js";
import {recordPipelineFallback, recordTtsRun} from "../common/ai-observability.js";
import {createOpenAiClient, resolveAiRuntimeTarget} from "./ai-runtime-target.js";
import {resolveAiChatOnlyModeForUser, resolveAiProviderInstanceRuntimeConfigForProvider} from "../common/user-ai-settings.js";
import {TELEGRAM_RICH_TEXT_LIMIT} from "../common/telegram-message-limits.js";
import {PSEUDO_TOOL_CALL_FALLBACK_TEXT, detectPseudoToolCallStart} from "./pseudo-tool-call-guard.js";

function nowIso(): string {
    return new Date().toISOString();
}

function createResponsePipelineState(options: UnifiedRunOptions): UserRequestPipelineState {
    return {
        requestId: options.requestId ?? `ai-response:${options.msg.chat.id}:${options.msg.message_id}:${Date.now()}`,
        chatId: options.msg.chat.id,
        messageId: options.msg.message_id,
        replyToMessageId: options.msg.reply_to_message?.message_id,
        fromId: options.msg.from?.id ?? 0,
        receivedAt: nowIso(),
        text: options.text,
        settings: {
            provider: options.provider,
            responseLanguage: options.responseLanguage ?? "default",
            contextSize: options.contextSize,
            voiceMode: options.voiceMode ?? "execute",
            imageOutputMode: "photo",
            chatOnlyMode: false,
            ignoreVoiceMessages: false,
            ignoreVideoMessages: false,
        },
        inputAttachments: [],
        outputAttachments: [],
        artifacts: [],
        toolRankDecisions: [],
        audit: [],
    };
}

async function runProviderModelCall(params: {
    options: UnifiedRunOptions;
    config: RuntimeConfigSnapshot;
    downloads: AiDownloadedFile[];
    prepared: PreparedUnifiedAiRequest;
    streamMessage: TelegramStreamMessage;
    signal: AbortSignal;
}): Promise<void> {
    const {options, config, downloads, prepared, streamMessage, signal} = params;
    const preparedDocumentRag = prepared.preparedDocumentRag;
    const documents = preparedDocumentRag?.provider === AiProvider.MISTRAL ? preparedDocumentRag.documents : [];

    aiLog("info", "request.provider.dispatch", {provider: providerName(options.provider)});

    switch (options.provider) {
        case AiProvider.OPENAI:
            await runOpenAi(
                AiProvider.OPENAI,
                options.msg,
                prepared.chatMessages as OpenAIChatMessage[],
                streamMessage,
                signal,
                options.stream ?? true,
                options.msg,
                config,
                prepared.toolContext,
                downloads,
                preparedDocumentRag?.provider === AiProvider.OPENAI ? preparedDocumentRag : undefined,
            );
            return;
        case AiProvider.OPENAI_COMPATIBLE:
            await runOpenAiCompatible(
                options.msg,
                prepared.chatMessages as OpenAIChatMessage[],
                streamMessage,
                signal,
                options.stream ?? true,
                options.msg,
                config,
                prepared.toolContext,
                downloads,
                preparedDocumentRag?.provider === AiProvider.OPENAI_COMPATIBLE ? preparedDocumentRag : undefined,
            );
            return;
        case AiProvider.OLLAMA:
            if (config.ollamaChatTarget.model?.includes("gpt-oss") && options.think) {
                options.think = "high";
            }

            await runOllama(
                options.msg,
                prepared.chatMessages as ChatMessage[],
                streamMessage,
                signal,
                ifTrue(options.stream),
                options.think ?? false,
                prepared.firstRoundStatus,
                config,
                prepared.toolContext,
                options.contextSize,
            );
            return;
        case AiProvider.MISTRAL:
            await runMistral(
                options.msg,
                prepared.chatMessages as MistralChatMessage[],
                documents,
                streamMessage,
                signal,
                options.stream ?? true,
                prepared.firstRoundStatus,
                config,
                prepared.toolContext,
            );
    }
}

async function synthesizeResponseIfRequested(params: {
    options: UnifiedRunOptions;
    config: RuntimeConfigSnapshot;
    streamMessage: TelegramStreamMessage;
}): Promise<"succeeded" | "skipped" | "failed"> {
    const {options, config, streamMessage} = params;

    if (!options.synthesizeSpeechResponse) return "skipped";
    const text = streamMessage.getText().trim();
    if (!text) return "skipped";

    if (options.synthesizeSpeechResponse === "auto") {
        const decisionStartedAt = Date.now();
        const decision = await decideAutoVoiceResponse({options, text});
        aiLog("info", "text_to_speech.auto_decision", {
            requestId: options.requestId,
            voice: decision.voice,
            reason: decision.reason,
            duration: aiLogDuration(decisionStartedAt),
            responseChars: text.length,
            userTextChars: options.text.length,
        });

        if (!decision.voice) return "skipped";
    }

    try {
        if (!options.msg.from?.id) {
            throw new Error(Environment.couldNotIdentifyUserForSpeechToTextText);
        }

        await sendSpeechChatAction(options.msg, "record_voice").catch(logError);
        const speed = 1;
        const synthesisStartedAt = Date.now();
        const speechProvider = isOpenAiFamilyProvider(options.provider) ? options.provider : AiProvider.OPENAI;
        const runtimeConfig = options.useUserProviderInstanceConfig === false
            ? undefined
            : await resolveAiProviderInstanceRuntimeConfigForProvider(options.msg.from?.id, speechProvider);
        const speech = await synthesizeSpeech({provider: speechProvider, text, speed, runtimeConfig});
        aiLog("info", "text_to_speech.synthesized", {
            requestId: options.requestId,
            provider: providerName(speech.provider),
            model: speech.model,
            speed,
            sizeBytes: speech.sizeBytes,
            duration: aiLogDuration(synthesisStartedAt),
        });
        const sendStartedAt = Date.now();
        const sent = await sendSynthesizedSpeech(options.msg, speech, {caption: false});
        aiLog("info", "text_to_speech.sent", {
            requestId: options.requestId,
            chatId: sent.chat.id,
            messageId: sent.message_id,
            duration: aiLogDuration(sendStartedAt),
        });
        streamMessage.recordOutputAttachment(speechToOutputAttachmentRecord(speech, sent.message_id));
        return "succeeded";
    } catch (error) {
        aiLog("error", "text_to_speech.failed", {
            provider: providerName(options.provider),
            model: snapshotModel(options.provider, config),
            error: error instanceof Error ? error.message : String(error),
        });
        return "failed";
    }
}

type AutoVoiceDecision = {
    voice: boolean;
    reason: string;
};

function truncateForAutoVoiceDecision(value: string, maxChars: number): string {
    return value.length > maxChars ? `${value.slice(0, maxChars)}...` : value;
}

function parseAutoVoiceDecision(raw: string | null | undefined): AutoVoiceDecision | null {
    if (!raw) return null;

    const trimmed = raw.trim();
    const jsonText = trimmed.match(/\{[\s\S]*\}/)?.[0] ?? trimmed;

    try {
        const parsed = JSON.parse(jsonText) as unknown;
        if (!parsed || typeof parsed !== "object") return null;
        const record = parsed as Record<string, unknown>;
        if (typeof record.voice !== "boolean") return null;
        return {
            voice: record.voice,
            reason: typeof record.reason === "string" ? record.reason.slice(0, 300) : "no reason",
        };
    } catch (error) {
        aiLog("warn", "text_to_speech.auto_decision.parse_failed", {
            error: error instanceof Error ? error.message : String(error),
            raw: trimmed.slice(0, 500),
        });
        return null;
    }
}

async function decideAutoVoiceResponse(params: {
    options: UnifiedRunOptions;
    text: string;
}): Promise<AutoVoiceDecision> {
    const provider = isOpenAiFamilyProvider(params.options.provider) ? params.options.provider : AiProvider.OPENAI;
    const target = resolveAiRuntimeTarget(provider, "chat");
    const openAi = createOpenAiClient(target);
    const response = await openAi.chat.completions.create({
        model: target.model,
        temperature: 0,
        response_format: {type: "json_object"},
        messages: [
            {
                role: "system",
                content: [
                    "Decide whether a Telegram bot answer should be sent as a voice message.",
                    "Return only JSON: { \"voice\": boolean, \"reason\": string }.",
                    "Prefer voice for short conversational, emotional, personal, or direct answers.",
                    "Prefer text for code, lists, tables, URLs, long technical explanations, formatted output, or anything users may need to copy/read carefully.",
                ].join("\n"),
            },
            {
                role: "user",
                content: JSON.stringify({
                    userText: truncateForAutoVoiceDecision(params.options.text, 1000),
                    responseText: truncateForAutoVoiceDecision(params.text, 2000),
                }),
            },
        ],
    });

    const parsed = parseAutoVoiceDecision(response.choices[0]?.message?.content);
    if (!parsed) {
        aiLog("warn", "text_to_speech.auto_decision.failed", {requestId: params.options.requestId});
        return {voice: false, reason: "decision_parse_failed"};
    }

    return parsed;
}

export async function runUnifiedAiResponsePipeline(params: {
    options: UnifiedRunOptions;
    config: RuntimeConfigSnapshot;
    downloads: AiDownloadedFile[];
    prepared: PreparedUnifiedAiRequest;
    streamMessage: TelegramStreamMessage;
    controller: AbortController;
}): Promise<void> {
    const {options, config, downloads, prepared, streamMessage, controller} = params;
    const chatOnlyMode = await resolveAiChatOnlyModeForUser(options.msg.from?.id);
    const state = createResponsePipelineState(options);
    const fallbackNotifier = new PipelineFallbackNotifier(options.msg, options.responseLanguage);
    const adapter = getProviderAdapter(options.provider);
    let selectedToolNames: string[] = [];
    let filteredTools: readonly unknown[] = [];
    let ttsStatus: "succeeded" | "skipped" | "failed" = "skipped";

    const stages: UserRequestPipelineStage[] = [
        {
            name: "audit_start",
            async run() {
                return {
                    stage: "audit_start",
                    status: "succeeded",
                    details: {
                        phase: "ai_response",
                        provider: options.provider,
                        model: snapshotModel(options.provider, config),
                        chatMessages: prepared.chatMessages.length,
                        hasDocumentRag: !!prepared.preparedDocumentRag,
                    },
                };
            },
        },
        {
            name: "tool_rank",
            async run() {
                let availableTools = adapter.rankTools(config, {
                    forCreator: options.msg.from?.id === Environment.CREATOR_ID,
                    vectorStoreIds: prepared.preparedDocumentRag?.provider === AiProvider.OPENAI || prepared.preparedDocumentRag?.provider === AiProvider.OPENAI_COMPATIBLE
                        ? prepared.preparedDocumentRag.vectorStoreIds
                        : [],
                });

                // Filter out skill-gated tools that aren't matched by active skills
                const activeSkillTools = prepared.toolContext.activeSkillToolNames;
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

                selectedToolNames = allToolSchemaNames(availableTools);
                filteredTools = availableTools;
                const decision = {
                    provider: options.provider,
                    round: state.toolRankDecisions.length,
                    availableTools: selectedToolNames,
                    selectedTools: selectedToolNames,
                    usedRanker: false,
                };
                state.toolRankDecisions.push(decision);
                aiLog("info", "tool_rank.selected", {
                    provider: options.provider,
                    model: snapshotModel(options.provider, config),
                    availableTools: selectedToolNames,
                    selectedTools: selectedToolNames,
                    usedRanker: false,
                    selectionMode: "skill_gating_only",
                    rankerDisabled: true,
                });

                return {
                    stage: "tool_rank",
                    status: "succeeded",
                    details: {
                        selectedTools: selectedToolNames,
                        usedRanker: false,
                        availableTools: selectedToolNames,
                        selectionMode: "skill_gating_only",
                        rankerDisabled: true,
                        toolRankDecision: decision,
                    },
                };
            },
        },
        {
            name: "filter_tools",
            async run() {
                return {
                    stage: "filter_tools",
                    status: "succeeded",
                    details: {
                        selectedTools: selectedToolNames,
                        filteredToolCount: filteredTools.length,
                    },
                };
            },
        },
        {
            name: "model_call",
            async run() {
                await runProviderModelCall({
                    options,
                    config,
                    downloads,
                    prepared,
                    streamMessage,
                    signal: controller.signal,
                });

                return {
                    stage: "model_call",
                    status: "succeeded",
                    details: {
                        modelOutput: summarizeModelOutput({
                            text: streamMessage.getText(),
                            toolExecutions: streamMessage.getToolExecutions(),
                            outputAttachments: streamMessage.getOutputAttachments(),
                        }),
                    },
                };
            },
        },
        {
            name: "tool_loop",
            async run() {
                const executions = streamMessage.getToolExecutions();
                const outputAttachments = streamMessage.getOutputAttachments();
                const summary = summarizeToolLoop({
                    text: streamMessage.getText(),
                    executions,
                    outputAttachments,
                });
                const persisted = await persistToolLoopSummaryArtifactAttachment({
                    chatId: options.msg.chat.id,
                    messageId: options.msg.message_id,
                    text: streamMessage.getText(),
                    executions,
                    outputAttachments,
                });

                if (persisted) {
                    await streamMessage.storeInternalAttachment(persisted);
                }

                return {
                    stage: "tool_loop",
                    ...summary,
                    details: {
                        ...summary.details,
                        persistedSummaryArtifact: !!persisted,
                    },
                };
            },
        },
        {
            name: "output_size_gate",
            async run() {
                const pseudoToolName = detectPseudoToolCallStart(streamMessage.getText());
                if (pseudoToolName) {
                    aiLog("warn", "response.pseudo_tool_call_guard", {
                        requestId: options.requestId,
                        toolName: pseudoToolName,
                    });
                    streamMessage.replaceText(PSEUDO_TOOL_CALL_FALLBACK_TEXT);
                }

                const originalChars = streamMessage.getText().length;
                if (originalChars > TELEGRAM_RICH_TEXT_LIMIT) {
                    streamMessage.replaceText(streamMessage.getText().slice(0, TELEGRAM_RICH_TEXT_LIMIT - 3) + "...");
                }

                return {
                    stage: "output_size_gate",
                    status: originalChars > TELEGRAM_RICH_TEXT_LIMIT || pseudoToolName ? "fallback" : "succeeded",
                    fallbackAction: originalChars > TELEGRAM_RICH_TEXT_LIMIT ? "notify_user" : undefined,
                    details: pseudoToolName ? {pseudoToolCallSuppressed: pseudoToolName} : undefined,
                };
            },
        },
        {
            name: "text_to_speech",
            async run() {
                ttsStatus = await synthesizeResponseIfRequested({options, config, streamMessage});
                recordTtsRun(ttsStatus);
                return {
                    stage: "text_to_speech",
                    status: ttsStatus,
                    fallbackAction: ttsStatus === "failed" ? "continue_without_stage" : undefined,
                };
            },
        },
        {
            name: "send_response",
            async run() {
                if (options.synthesizeSpeechResponse && ttsStatus === "succeeded") {
                    await streamMessage.discardResponseMessage();
                    return {
                        stage: "send_response",
                        status: "skipped",
                        details: {reason: "voice_response_sent"},
                    };
                }

                await streamMessage.finish();
                return {
                    stage: "send_response",
                    status: "succeeded",
                };
            },
        },
        {
            name: "persist_output_artifacts",
            async run() {
                const outputAttachments = streamMessage.getOutputAttachments();
                const artifact = await persistFinalTextArtifactAttachment({
                    provider: options.provider,
                    model: snapshotModel(options.provider, config),
                    text: streamMessage.getText(),
                    chatId: options.msg.chat.id,
                    messageId: options.msg.message_id,
                });

                if (artifact) {
                    await streamMessage.storeInternalAttachment(artifact);
                }

                return {
                    stage: "persist_output_artifacts",
                    status: artifact || outputAttachments.length ? "succeeded" : "skipped",
                    details: {
                        finalTextPersisted: !!artifact,
                        outputAttachments,
                    },
                };
            },
        },
        {
            name: "audit_finish",
            async run() {
                return {
                    stage: "audit_finish",
                    status: "succeeded",
                    details: {
                        phase: "ai_response",
                        textChars: streamMessage.getText().length,
                        toolExecutions: streamMessage.getToolExecutions().length,
                        outputAttachments: streamMessage.getOutputAttachments().length,
                    },
                };
            },
        },
    ];

    const stageNames: PipelineStageName[] = [
        "audit_start",
        "model_call",
        ...(chatOnlyMode ? [] : ["tool_rank", "filter_tools", "tool_loop"] as PipelineStageName[]),
        "output_size_gate",
        "text_to_speech",
        "send_response",
        "persist_output_artifacts",
        "audit_finish",
    ] as const;

    const responsePipeline = new UserRequestPipeline({
        stages,
        stageNames,
        onFallback: async decision => {
            recordPipelineFallback(decision.action);
            if (decision.action === "use_alternate_target") {
                aiLog("warn", "response.fallback.use_alternate_target", {
                    provider: options.provider,
                    stage: decision.stage,
                    reason: decision.reason,
                    requestId: state.requestId,
                    ...buildToolRankFallbackTargetDetails(options.provider, config),
                });
            }

            if (decision.action === "fail_request") {
                aiLog("error", "response.fallback.fail_request", {
                    provider: options.provider,
                    stage: decision.stage,
                    reason: decision.reason,
                    requestId: state.requestId,
                });
            }

            const notification = decision.action === "fail_request"
                ? { notified: false }
                : await fallbackNotifier.notify(state.requestId, decision);
            state.audit.push({
                stage: decision.stage,
                status: "fallback",
                startedAt: new Date().toISOString(),
                finishedAt: new Date().toISOString(),
                details: {
                    fallbackAction: decision.action,
                    fallbackNotification: notification.text,
                    fallbackNotified: notification.notified,
                    reason: decision.reason,
                    ...(decision.action === "use_alternate_target"
                        ? buildToolRankFallbackTargetDetails(options.provider, config)
                        : {}),
                },
            });
        },
    });

    try {
        await responsePipeline.run(state, controller.signal);
        await streamMessage.storePipelineAudit(state.audit);
    } catch (error) {
        await streamMessage.storePipelineAudit(state.audit).catch(logError);
        throw error;
    } finally {
        const cleanupState = createResponsePipelineState(options);
        const cleanupPipeline = new UserRequestPipeline({
            stages: [{
                name: "cleanup",
                async run() {
                    await prepared.cleanup();
                    return {
                        stage: "cleanup",
                        status: "succeeded",
                    };
                },
            }],
            stageNames: ["cleanup"],
        });

        try {
            await cleanupPipeline.run(cleanupState, controller.signal);
            await streamMessage.storePipelineAudit(cleanupState.audit);
        } catch (error) {
            await streamMessage.storePipelineAudit(cleanupState.audit).catch(logError);
            logError(error instanceof Error ? error : String(error));
        }
    }
}
