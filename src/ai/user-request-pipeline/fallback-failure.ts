import type {PipelineFallbackDecision} from "./fallback-executor.js";

export class PipelineRequestFailure extends Error {
    constructor(
        public readonly decision: PipelineFallbackDecision,
        message: string,
        public readonly originalError?: unknown,
    ) {
        super(message);
        this.name = "PipelineRequestFailure";
        if (originalError instanceof Error) {
            this.stack = originalError.stack;
        }
    }
}

export function raisePipelineRequestFailure(
    decision: PipelineFallbackDecision,
    stageName: string,
    originalError?: unknown,
): never {
    throw new PipelineRequestFailure(
        decision,
        `Pipeline send failed at stage ${stageName} with fallback action ${decision.action}`,
        originalError,
    );
}
