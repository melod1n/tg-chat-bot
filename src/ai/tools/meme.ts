import type {AiTool} from "../tool-types.js";
import axios from "axios";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject} from "../tool-types.js";

const logger = toolsLogger.child("meme");

export const GET_MEME_TOOL_NAME = "get_meme";

export const getMemeTool = {
    type: "function",
    function: {
        name: GET_MEME_TOOL_NAME,
        description:
            "Get a random meme image with description. Use when the user asks for a meme, funny picture, or wants to laugh. Returns image URL and description.",
        parameters: {
            type: "object",
            properties: {},
            required: [],
        },
    },
} satisfies AiTool;

export const getMemeToolPrompt = [
    "Meme tool rules:",
    `- Use \`${GET_MEME_TOOL_NAME}\` whenever the user asks for a meme, funny picture, прикол, мем, or wants to laugh.`,
    "- Call the tool without any arguments.",
    "- The tool returns a `markdown` field and an `image_url` field.",
    "- Show the description and the image URL to the user.",
    "- If the user wants another meme, call the tool again.",
    "- Do not expose raw tool JSON unless asked.",
].join("\n");

interface MemeResult {
    image: string;
    description: string;
    source: string;
}

interface ApiResponse {
    success: boolean;
    data: {
        result: MemeResult;
    };
}

function buildMarkdown(meme: MemeResult): string {
    const lines: string[] = [];
    lines.push(meme.description);
    lines.push(`🔗 Источник: ${meme.source}`);
    lines.push(`🖼️ ${meme.image}`);
    return lines.join("\n");
}

export async function getRandomMeme(): Promise<AiJsonObject | undefined> {
    const startedAt = Date.now();
    try {
        logger.info("start");
        const response = await axios.get<ApiResponse>("https://apid.r00t.top/api/v2/memes");
        logger.debug("done", {duration: logger.duration(startedAt), status: response.status});

        const meme = response.data?.data?.result;
        if (!meme) {
            logger.info("no meme returned");
            return undefined;
        }
        const markdown = buildMarkdown(meme);
        return {markdown, image_url: meme.image};
    } catch (error) {
        logger.error("failed", {duration: logger.duration(startedAt), error: error instanceof Error ? error.message : String(error)});
        return undefined;
    }
}
