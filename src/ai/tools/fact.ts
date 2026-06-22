import type {AiTool} from "../tool-types.js";
import axios from "axios";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject} from "../tool-types.js";

const logger = toolsLogger.child("fact");

export const GET_FACT_TOOL_NAME = "get_fact";

export const getFactTool = {
    type: "function",
    function: {
        name: GET_FACT_TOOL_NAME,
        description:
            "Get a random interesting fact. Use when the user asks for a fact, interesting information, or 'tell me something interesting'. Returns pre-formatted Markdown.",
        parameters: {
            type: "object",
            properties: {},
            required: [],
        },
    },
} satisfies AiTool;

export const getFactToolPrompt = [
    "Fact tool rules:",
    `- Use \`${GET_FACT_TOOL_NAME}\` whenever the user asks for a fact, интересный факт, расскажи что-нибудь, or interesting information.`,
    "- Call the tool without any arguments.",
    "- The tool returns pre-formatted Markdown in a `markdown` field.",
    "- Use the returned `markdown` content directly — do NOT reformat or rebuild.",
    "- If the user wants another fact, call the tool again.",
    "- Do not expose raw tool JSON unless asked.",
].join("\n");

interface FactResult {
    category: string;
    content: string;
}

interface ApiResponse {
    success: boolean;
    data: {
        result: FactResult;
    };
}

function buildMarkdown(fact: FactResult): string {
    const lines: string[] = [];
    lines.push(`💡 *Факт дня* [${fact.category}]`);
    lines.push("");
    lines.push(fact.content);
    return lines.join("\n");
}

export async function getRandomFact(): Promise<AiJsonObject | undefined> {
    const startedAt = Date.now();
    try {
        logger.info("start");
        const response = await axios.get<ApiResponse>("https://apid.r00t.top/api/v2/facts");
        logger.debug("done", {duration: logger.duration(startedAt), status: response.status});

        const fact = response.data?.data?.result;
        if (!fact) {
            logger.info("no fact returned");
            return undefined;
        }
        const markdown = buildMarkdown(fact);
        return {markdown, category: fact.category};
    } catch (error) {
        logger.error("failed", {duration: logger.duration(startedAt), error: error instanceof Error ? error.message : String(error)});
        return undefined;
    }
}
