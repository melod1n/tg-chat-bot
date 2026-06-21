import type {
    ResponseCreateParamsNonStreaming,
    ResponseCreateParamsStreaming,
    ResponseInputItem,
} from "openai/resources/responses/responses";
import type {OpenAiResponseOutputItem} from "./unified-ai-runner.shared.js";

export function buildOpenAiResponsesRequest(params: {
    model: string;
    input: Array<ResponseInputItem | OpenAiResponseOutputItem>;
    stream?: boolean;
    tools?: ResponseCreateParamsNonStreaming["tools"];
}): ResponseCreateParamsNonStreaming | ResponseCreateParamsStreaming {
    return {
        model: params.model,
        input: params.input as ResponseInputItem[],
        ...(params.stream ? {stream: true, parallel_tool_calls: true} : {}),
        tools: params.tools,
    };
}
