import type {AiTool} from "../tool-types.js";
import axios from "axios";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject} from "../tool-types.js";

const logger = toolsLogger.child("currency-history");

export const GET_CURRENCY_HISTORY_TOOL_NAME = "get_currency_history";

export const getCurrencyHistoryTool = {
    type: "function",
    function: {
        name: GET_CURRENCY_HISTORY_TOOL_NAME,
        description:
            "Get historical exchange rates for a currency pair over the last ~30 days. Use when the user asks about rate trends, price history, or 'how has X changed'. Returns pre-formatted Markdown.",
        parameters: {
            type: "object",
            properties: {
                pair: {
                    type: "string",
                    description: "Currency pair key (e.g. usd_to_rub, btc_to_usd)",
                },
            },
            required: ["pair"],
        },
    },
} satisfies AiTool;

export const getCurrencyHistoryToolPrompt = [
    "Currency history tool rules:",
    `- Use \`${GET_CURRENCY_HISTORY_TOOL_NAME}\` when the user asks about exchange rate trends, price history, or how a currency pair has changed over time.`,
    "- Do not use this tool for the current/latest rate — use `get_financial_market_data` instead.",
    "",
    "Arguments:",
    "- `pair`: the currency pair key (e.g. `usd_to_rub`, `btc_to_usd`).",
    "",
    "Returned data:",
    "- The tool returns pre-formatted Markdown in a `markdown` field.",
    "- Use the returned `markdown` content directly — do NOT reformat or rebuild tables.",
    "",
    "After the tool returns:",
    "- Paste the returned `markdown` content directly into the reply.",
    "- Do not modify or reflow the Markdown tables.",
    "- Do not expose raw tool JSON unless asked.",
].join("\n");

interface HistoryItem {
    price: string;
    createdAt: string;
}

interface HistoryResponse {
    success: boolean;
    data: HistoryItem[];
}

function getDecimals(pair: string): number {
    // Crypto pairs typically benefit from more decimal places
    if (pair.startsWith("btc_") || pair.startsWith("eth_") || pair.startsWith("sol_") || pair.startsWith("ton_")) {
        return 4;
    }
    return 2;
}

function buildHistoryMarkdown(pair: string, items: HistoryItem[]): string {
    const decimals = getDecimals(pair);
    const lines: string[] = [];
    lines.push(`\ud83d\udcc8 *\u0418\u0441\u0442\u043e\u0440\u0438\u044f \u043a\u0443\u0440\u0441\u0430 ${pair}* (\u0437\u0430 ~30 \u0434\u043d\u0435\u0439)`);
    lines.push("");
    lines.push("| \u0414\u0430\u0442\u0430 | \u041a\u0443\u0440\u0441 |");
    lines.push("|------|------|");

    for (const item of items) {
        const date = new Date(item.createdAt).toLocaleDateString("ru-RU");
        const price = parseFloat(item.price).toFixed(decimals);
        lines.push(`| ${date} | ${price} |`);
    }

    return lines.join("\n").trimEnd() + "\n";
}

export async function getCurrencyHistory(args?: {pair?: string}): Promise<AiJsonObject | undefined> {
    const startedAt = Date.now();
    try {
        const pair = args?.pair;

        if (!pair) {
            logger.info("missing required arg: pair");
            return undefined;
        }

        logger.info("start", {pair});

        const response = await axios.get<HistoryResponse>(
            `https://apid.r00t.top/api/v2/currency/rates/${encodeURIComponent(pair)}/history`,
        );
        logger.debug("done", {duration: logger.duration(startedAt), status: response.status});

        const apiData = response.data;
        const items = apiData.data;

        if (!items || items.length === 0) {
            logger.info("no history data");
            return {markdown: ""};
        }

        // Sort newest-first
        const sorted = [...items].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );

        const markdown = buildHistoryMarkdown(pair, sorted);
        return {markdown};
    } catch (error) {
        logger.error("failed", {duration: logger.duration(startedAt), error: error instanceof Error ? error.message : String(error)});
        return undefined;
    }
}
