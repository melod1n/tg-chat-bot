import {AiProvider} from "../model/ai-provider.js";
import type {BoundaryValue} from "../common/boundary-types.js";
import type {RuntimeConfigSnapshot, ToolCallData} from "./unified-ai-runner.shared.js";
import {getMistralTools, getOllamaTools, getOpenAICompatibleResponsesTools, getOpenAIResponsesTools} from "./tool-mappers.js";
import type {MistralChatMessage as MistralMessageType} from "./mistral-chat-message.js";
import type {OpenAIChatMessage as OpenAiMessageType} from "./openai-chat-message.js";
import type {Message as OllamaMessage} from "ollama";
import {
    extractMistralTextDelta,
    extractMistralToolCalls,
    extractOllamaTextDelta,
    extractOllamaToolCalls,
    extractOpenAiCompatibleStreamingToolCalls,
    extractOpenAiCompatibleTextDelta,
    extractOpenAiCompatibleToolCalls,
    extractOpenAiTextDelta,
    extractOpenAiStreamingToolCalls,
    extractOpenAiToolCalls,
} from "./provider-adapter-contract.js";
import {buildOpenAiCompatibleExtraTools, buildOpenAiExtraTools} from "./openai-extra-tools.js";

export type ProviderRankToolOptions = {
    forCreator?: boolean;
    vectorStoreIds?: string[];
};

export interface AiProviderAdapter {
    readonly provider: AiProvider;
    mapMessages(messages: readonly unknown[]): unknown[];
    rankTools(config: RuntimeConfigSnapshot, options?: ProviderRankToolOptions): readonly BoundaryValue[];
    callModel<T>(request: unknown, execute: () => Promise<T>): Promise<T>;
    extractTextDelta(input: unknown): string;
    extractToolCalls(input: unknown): ToolCallData[];
    extractStreamingToolCalls(input: unknown): ToolCallData[];
    appendToolResults(messages: unknown[], calls: ToolCallData[], results: string[]): void;
    finalize(): Promise<void>;
}

function appendOllamaToolResults(messages: unknown[], calls: ToolCallData[], results: string[]): void {
    for (const [index, call] of calls.entries()) {
        messages.push({
            role: "tool",
            content: results[index] ?? "",
            tool_name: call.name,
        });
    }
}

class OpenAiProviderAdapter implements AiProviderAdapter {
    readonly provider: AiProvider;

    constructor(provider: AiProvider) {
        this.provider = provider;
    }

    mapMessages(messages: readonly unknown[]): unknown[] {
        return messages as OpenAiMessageType[];
    }

    rankTools(config: RuntimeConfigSnapshot, options?: ProviderRankToolOptions): readonly BoundaryValue[] {
        const tools: BoundaryValue[] = [...getOpenAIResponsesTools(options?.forCreator) as BoundaryValue[]];

        tools.push(...buildOpenAiExtraTools(this.provider, config, options?.vectorStoreIds));

        return tools;
    }

    async callModel<T>(_request: unknown, execute: () => Promise<T>): Promise<T> {
        return execute();
    }

    extractTextDelta(input: unknown): string {
        return extractOpenAiTextDelta(input);
    }

    extractToolCalls(input: unknown): ToolCallData[] {
        return extractOpenAiToolCalls(input);
    }

    extractStreamingToolCalls(input: unknown): ToolCallData[] {
        return extractOpenAiStreamingToolCalls(input);
    }

    appendToolResults(messages: unknown[], calls: ToolCallData[], results: string[]): void {
        for (const [index, call] of calls.entries()) {
            messages.push({
                type: "function_call_output",
                call_id: call.id,
                output: results[index] ?? "",
            });
        }
    }

    async finalize(): Promise<void> {
        return;
    }
}

class OpenAiCompatibleProviderAdapter implements AiProviderAdapter {
    readonly provider = AiProvider.OPENAI_COMPATIBLE;

    mapMessages(messages: readonly unknown[]): unknown[] {
        return messages as OpenAiMessageType[];
    }

    rankTools(config: RuntimeConfigSnapshot, options?: ProviderRankToolOptions): readonly BoundaryValue[] {
        const tools: BoundaryValue[] = [...getOpenAICompatibleResponsesTools(options?.forCreator) as BoundaryValue[]];

        tools.push(...buildOpenAiCompatibleExtraTools(config, options?.vectorStoreIds));

        return tools;
    }

    async callModel<T>(_request: unknown, execute: () => Promise<T>): Promise<T> {
        return execute();
    }

    extractTextDelta(input: unknown): string {
        return extractOpenAiCompatibleTextDelta(input);
    }

    extractToolCalls(input: unknown): ToolCallData[] {
        return extractOpenAiCompatibleToolCalls(input);
    }

    extractStreamingToolCalls(input: unknown): ToolCallData[] {
        return extractOpenAiCompatibleStreamingToolCalls(input);
    }

    appendToolResults(messages: unknown[], calls: ToolCallData[], results: string[]): void {
        for (const [index, call] of calls.entries()) {
            messages.push({
                type: "function_call_output",
                call_id: call.id,
                output: results[index] ?? "",
            });
        }
    }

    async finalize(): Promise<void> {
        return;
    }
}

class MistralProviderAdapter implements AiProviderAdapter {
    readonly provider = AiProvider.MISTRAL;

    mapMessages(messages: readonly unknown[]): unknown[] {
        return messages as MistralMessageType[];
    }

    rankTools(_config: RuntimeConfigSnapshot, options?: ProviderRankToolOptions): readonly BoundaryValue[] {
        return getMistralTools(options?.forCreator) as BoundaryValue[];
    }

    async callModel<T>(_request: unknown, execute: () => Promise<T>): Promise<T> {
        return execute();
    }

    extractTextDelta(input: unknown): string {
        return extractMistralTextDelta(input);
    }

    extractToolCalls(input: unknown): ToolCallData[] {
        return extractMistralToolCalls(input);
    }

    extractStreamingToolCalls(input: unknown): ToolCallData[] {
        return this.extractToolCalls(input);
    }

    appendToolResults(messages: unknown[], calls: ToolCallData[], results: string[]): void {
        for (const [index, call] of calls.entries()) {
            messages.push({
                role: "tool",
                name: call.name,
                toolCallId: call.id,
                content: results[index] ?? "",
            });
        }
    }

    async finalize(): Promise<void> {
        return;
    }
}

class OllamaProviderAdapter implements AiProviderAdapter {
    readonly provider = AiProvider.OLLAMA;

    mapMessages(messages: readonly unknown[]): unknown[] {
        return messages as OllamaMessage[];
    }

    rankTools(_config: RuntimeConfigSnapshot, options?: ProviderRankToolOptions): readonly BoundaryValue[] {
        return getOllamaTools(options?.forCreator) as BoundaryValue[];
    }

    async callModel<T>(_request: unknown, execute: () => Promise<T>): Promise<T> {
        return execute();
    }

    extractTextDelta(input: unknown): string {
        return extractOllamaTextDelta(input);
    }

    extractToolCalls(input: unknown): ToolCallData[] {
        return extractOllamaToolCalls(input);
    }

    extractStreamingToolCalls(input: unknown): ToolCallData[] {
        return this.extractToolCalls(input);
    }

    appendToolResults(messages: unknown[], calls: ToolCallData[], results: string[]): void {
        appendOllamaToolResults(messages, calls, results);
    }

    async finalize(): Promise<void> {
        return;
    }
}

export function getProviderAdapter(provider: AiProvider): AiProviderAdapter {
    switch (provider) {
        case AiProvider.OPENAI:
            return new OpenAiProviderAdapter(provider);
        case AiProvider.OPENAI_COMPATIBLE:
            return new OpenAiCompatibleProviderAdapter();
        case AiProvider.MISTRAL:
            return new MistralProviderAdapter();
        case AiProvider.OLLAMA:
            return new OllamaProviderAdapter();
    }
}
