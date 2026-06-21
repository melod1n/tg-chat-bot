import {AiProvider, aiProviderDisplayName} from "../model/ai-provider.js";

const PROVIDER_ALIASES = new Map<string, AiProvider>([
    ["openai", AiProvider.OPENAI],
    ["chatgpt", AiProvider.OPENAI],
    ["gpt", AiProvider.OPENAI],
    ["openaicompatible", AiProvider.OPENAI_COMPATIBLE],
    ["mistral", AiProvider.MISTRAL],
    ["ollama", AiProvider.OLLAMA],
]);

function normalizeProviderAlias(token: string): string {
    return token
        .trim()
        .toLowerCase()
        .replace(/:$/, "")
        .replace(/[\s_-]+/g, "");
}

export function parseProviderToken(token: string | undefined): AiProvider | undefined {
    if (!token) return undefined;
    return PROVIDER_ALIASES.get(normalizeProviderAlias(token));
}

export function providerDisplayName(provider: AiProvider): string {
    return aiProviderDisplayName(provider);
}
