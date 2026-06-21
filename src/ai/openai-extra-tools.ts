import type {BoundaryValue} from "../common/boundary-types.js";
import {AiProvider} from "../model/ai-provider.js";
import type {RuntimeConfigSnapshot} from "./unified-ai-runner.shared.js";
import {OPENAI_IMAGE_PARTIALS, openAiCompatibleRuntimeConfig, openAiFamilyRuntimeConfig} from "./unified-ai-runner.shared.js";

export function buildOpenAiExtraTools(provider: AiProvider, config: RuntimeConfigSnapshot, vectorStoreIds?: readonly string[]): BoundaryValue[] {
    const tools: BoundaryValue[] = [];
    const providerConfig = openAiFamilyRuntimeConfig(provider, config);

    if (vectorStoreIds?.length && providerConfig.enableFileSearch) {
        tools.push({
            type: "file_search",
            vector_store_ids: vectorStoreIds,
        });
    }

    if (providerConfig.enableCodeInterpreter) {
        tools.push({
            type: "code_interpreter",
            container: {type: "auto"},
        });
    }

    if (providerConfig.enableImageGeneration) {
        tools.push({
            type: "image_generation",
            model: providerConfig.imageTarget.model,
            size: "auto",
            moderation: "low",
            output_format: "png",
            partial_images: OPENAI_IMAGE_PARTIALS,
        });
    }

    if (providerConfig.enableWebSearch) {
        tools.push({type: "web_search"});
    }

    return tools;
}

export function buildOpenAiCompatibleExtraTools(config: RuntimeConfigSnapshot, vectorStoreIds?: readonly string[]): BoundaryValue[] {
    const tools: BoundaryValue[] = [];
    const providerConfig = openAiCompatibleRuntimeConfig(config);

    if (vectorStoreIds?.length && providerConfig.enableFileSearch) {
        tools.push({
            type: "file_search",
            vector_store_ids: vectorStoreIds,
        });
    }

    if (providerConfig.enableCodeInterpreter) {
        tools.push({
            type: "code_interpreter",
            container: {type: "auto"},
        });
    }

    if (providerConfig.enableImageGeneration) {
        tools.push({
            type: "image_generation",
            model: providerConfig.imageTarget.model,
            size: "auto",
            moderation: "low",
            output_format: "png",
            partial_images: OPENAI_IMAGE_PARTIALS,
        });
    }

    if (providerConfig.enableWebSearch) {
        tools.push({type: "web_search"});
    }

    return tools;
}
