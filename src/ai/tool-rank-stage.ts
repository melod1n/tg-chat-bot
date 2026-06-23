import type {AiProvider} from "../model/ai-provider.js";
import type {BoundaryValue} from "../common/boundary-types.js";
import {Environment} from "../common/environment.js";
import type {TelegramStreamMessage} from "./telegram-stream-message.js";
import type {RuntimeConfigSnapshot} from "./unified-ai-runner.shared.js";
import {allToolSchemaNames, toolSchemaNames} from "./tool-schema-utils.js";
import {resolveToolRankerFallbackSelection} from "./tool-ranker-fallback.js";
import type {ToolRanker} from "./unified-ai-runner.tool-ranker.js";
import type {PipelineAuditEvent} from "./user-request-pipeline/types.js";
import {aiLog} from "../logging/ai-logger.js";

function latestUserText(messages: readonly { role?: string; content?: unknown }[]): string {
    for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i];
        if (message?.role !== "user") continue;
        if (typeof message.content === "string") return message.content;
        if (Array.isArray(message.content)) {
            return message.content
                .map(part => typeof part === "object" && part !== null && "text" in part && typeof (part as { text?: unknown }).text === "string"
                    ? (part as { text: string }).text
                    : "")
                .filter(Boolean)
                .join("\n");
        }
    }

    return "";
}

export async function runToolRankStage(params: {
    provider: AiProvider;
    model: string;
    round: number;
    config: RuntimeConfigSnapshot;
    availableTools: readonly BoundaryValue[];
    messages: readonly { role?: string; content?: unknown }[];
    streamMessage: TelegramStreamMessage;
    signal: AbortSignal;
    toolRanker?: ToolRanker;
    storeAudit?: (params: {
        streamMessage: TelegramStreamMessage;
        provider: AiProvider;
        model: string;
        round: number;
        startedAt: number;
        startedAtIso: string;
        availableTools: string[];
        selectedTools?: string[];
        usedRanker?: boolean;
        error?: unknown;
    }) => Promise<void>;
}): Promise<{
    filteredTools: BoundaryValue[];
    selectedToolNames: string[];
    usedRanker: boolean;
}> {
    const startedAt = Date.now();
    const startedAtIso = new Date().toISOString();
    const filterSelectedTools = (selectedToolNames: readonly string[]): BoundaryValue[] => {
        const selected = new Set(selectedToolNames);
        return params.availableTools.filter(tool => toolSchemaNames(tool).some(name => selected.has(name)));
    };
    const storeAudit = params.storeAudit ?? (async (auditParams: {
        streamMessage: TelegramStreamMessage;
        provider: AiProvider;
        model: string;
        round: number;
        startedAt: number;
        startedAtIso: string;
        availableTools: string[];
        selectedTools?: string[];
        usedRanker?: boolean;
        error?: unknown;
    }) => {
        const event: PipelineAuditEvent = {
            stage: "tool_rank",
            status: auditParams.error ? "failed" : "succeeded",
            startedAt: auditParams.startedAtIso,
            finishedAt: new Date().toISOString(),
            durationMs: Date.now() - auditParams.startedAt,
            provider: auditParams.provider,
            model: auditParams.model,
            details: {
                round: auditParams.round,
                availableTools: auditParams.availableTools,
                selectedTools: auditParams.selectedTools ?? [],
                usedRanker: auditParams.usedRanker ?? false,
                toolRankDecision: {
                    provider: auditParams.provider,
                    round: auditParams.round,
                    availableTools: auditParams.availableTools,
                    selectedTools: auditParams.selectedTools ?? [],
                    usedRanker: auditParams.usedRanker ?? false,
                },
            },
            error: auditParams.error instanceof Error ? auditParams.error.message : auditParams.error ? String(auditParams.error) : undefined,
        };

        await auditParams.streamMessage.storePipelineAudit([event]);
    });

    if (Environment.SHOW_TOOL_RANK_STATUS) {
        params.streamMessage.setStatus("🧩 Выбираю подходящие инструменты...");
        await params.streamMessage.flush();
    }

    try {
        if (!params.config.enableToolRanking) {
            const selection = resolveToolRankerFallbackSelection({
                fallbackPolicy: params.config.toolRankerFallbackPolicy,
                availableToolNames: allToolSchemaNames(params.availableTools),
            });

            if (Environment.SHOW_TOOL_RANK_STATUS) {
                params.streamMessage.clearStatus();
                await params.streamMessage.flush();
            }
            await storeAudit({
                streamMessage: params.streamMessage,
                provider: params.provider,
                model: params.model,
                round: params.round,
                startedAt,
                startedAtIso,
                availableTools: allToolSchemaNames(params.availableTools),
                selectedTools: selection.toolNames,
                usedRanker: false,
            });
            aiLog("info", "tool_rank.selected", {
                provider: params.provider,
                model: params.model,
                availableTools: allToolSchemaNames(params.availableTools),
                selectedTools: selection.toolNames,
                usedRanker: false,
            });

            return {
                filteredTools: filterSelectedTools(selection.toolNames),
                selectedToolNames: selection.toolNames,
                usedRanker: false,
            };
        }

        const toolRanker = params.toolRanker ?? new (await import("./unified-ai-runner.tool-ranker.js")).ToolRanker(params.config);
        const selection = await toolRanker.selectTools({
            provider: params.provider,
            userQuery: latestUserText(params.messages),
            availableTools: params.availableTools,
            round: params.round,
            signal: params.signal,
        });

        if (Environment.SHOW_TOOL_RANK_STATUS) {
            params.streamMessage.clearStatus();
            await params.streamMessage.flush();
        }
        await storeAudit({
            streamMessage: params.streamMessage,
            provider: params.provider,
            model: params.model,
            round: params.round,
            startedAt,
            startedAtIso,
            availableTools: allToolSchemaNames(params.availableTools),
            selectedTools: selection.toolNames,
            usedRanker: selection.usedRanker,
        });
        aiLog("info", "tool_rank.selected", {
            provider: params.provider,
            model: params.model,
            availableTools: allToolSchemaNames(params.availableTools),
            selectedTools: selection.toolNames,
            usedRanker: selection.usedRanker,
        });

        return {
            filteredTools: filterSelectedTools(selection.toolNames),
            selectedToolNames: selection.toolNames,
            usedRanker: selection.usedRanker,
        };
    } catch (error) {
        if (Environment.SHOW_TOOL_RANK_STATUS) {
            params.streamMessage.clearStatus();
            await params.streamMessage.flush();
        }
        await storeAudit({
            streamMessage: params.streamMessage,
            provider: params.provider,
            model: params.model,
            round: params.round,
            startedAt,
            startedAtIso,
            availableTools: allToolSchemaNames(params.availableTools),
            error,
        });
        throw error;
    }
}
