export enum AiProvider {
    OLLAMA = "OLLAMA",
    MISTRAL = "MISTRAL",
    OPENAI = "OPENAI",
    OPENAI_COMPATIBLE = "OPENAI_COMPATIBLE",
}

export function isOpenAiFamilyProvider(provider: AiProvider): boolean {
    return provider === AiProvider.OPENAI || provider === AiProvider.OPENAI_COMPATIBLE;
}

export function aiProviderDisplayName(provider: AiProvider): string {
    switch (provider) {
        case AiProvider.OLLAMA:
            return "Ollama";
        case AiProvider.MISTRAL:
            return "Mistral";
        case AiProvider.OPENAI:
            return "OpenAI";
        case AiProvider.OPENAI_COMPATIBLE:
            return "OpenAI Compatible";
    }
}
