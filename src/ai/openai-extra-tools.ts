import type {BoundaryValue} from "../common/boundary-types.js";
import type {RuntimeConfigSnapshot} from "./unified-ai-runner.shared.js";

export function buildOpenAiExtraTools(config: RuntimeConfigSnapshot, vectorStoreIds?: readonly string[]): BoundaryValue[] {
    const tools: BoundaryValue[] = [];

    if (vectorStoreIds?.length && config.openAiEnableFileSearch) {
        tools.push({
            type: "file_search",
            vector_store_ids: vectorStoreIds,
        });
    }

    if (config.openAiEnableCodeInterpreter) {
        tools.push({
            type: "code_interpreter",
            container: {type: "auto"},
        });
    }

    if (config.openAiEnableImageGeneration) {
        tools.push({
            type: "image_generation",
            model: config.openAiImageTarget.model,
            size: "auto",
            moderation: "low",
            output_format: "png",
            partial_images: 3,
        });
    }

    if (config.openAiEnableWebSearch) {
        tools.push({type: "web_search"});
    }

    return tools;
}
