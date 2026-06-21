import type {AiJsonObject, AiJsonValue} from "../tool-types.js";
import type {ToolRuntimeContext} from "./runtime.js";

export type ToolHandler = (args?: AiJsonObject, context?: ToolRuntimeContext) => Promise<AiJsonValue | string | null | undefined> | AiJsonValue | string | null | undefined;
