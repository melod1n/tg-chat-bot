import {ToolRankerFallbackPolicy} from "../common/policies.js";
import {decidePipelineFallback} from "./user-request-pipeline/fallback-executor.js";
import type {PipelineFallbackDecision} from "./user-request-pipeline/fallback-executor.js";
import {MEMORY_TOOL_NAMES} from "./tools/user-memory.js";

const DEFAULT_TOOL_NAMES = [
    "get_datetime",
    "get_financial_market_data",
    ...MEMORY_TOOL_NAMES,
];

export type ToolRankerFallbackSelection = {
    toolNames: string[];
    usedRanker: boolean;
};

export type ToolRankerFallbackDecision = PipelineFallbackDecision & ToolRankerFallbackSelection;

function fallbackActionForPolicy(policy: ToolRankerFallbackPolicy) {
    return policy === ToolRankerFallbackPolicy.MAIN_MODEL
        ? "use_alternate_target"
        : "continue_without_stage";
}

export function decideToolRankerFallback(params: {
    fallbackPolicy: ToolRankerFallbackPolicy;
    availableToolNames: readonly string[];
    reason: "unavailable" | "failed";
}): ToolRankerFallbackDecision {
    const action = fallbackActionForPolicy(params.fallbackPolicy);
    const decision = decidePipelineFallback({
        stage: "tool_rank",
        reason: params.reason,
        policies: [{
            stage: "tool_rank",
            onUnavailable: action,
            onFailed: action,
        }],
    });

    return {
        ...decision,
        toolNames: params.fallbackPolicy === ToolRankerFallbackPolicy.NO_TOOLS
            ? []
            : params.fallbackPolicy === ToolRankerFallbackPolicy.DEFAULT_TOOLS
                ? DEFAULT_TOOL_NAMES.filter(name => params.availableToolNames.includes(name))
            : [...params.availableToolNames],
        usedRanker: false,
    };
}

export function resolveToolRankerFallbackSelection(params: {
    fallbackPolicy: ToolRankerFallbackPolicy;
    availableToolNames: readonly string[];
}): ToolRankerFallbackSelection {
    const decision = decideToolRankerFallback({
        fallbackPolicy: params.fallbackPolicy,
        availableToolNames: params.availableToolNames,
        reason: "failed",
    });

    return {
        toolNames: decision.toolNames,
        usedRanker: decision.usedRanker,
    };
}
