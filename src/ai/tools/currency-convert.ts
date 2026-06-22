import type {AiTool} from "../tool-types.js";
import axios from "axios";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject} from "../tool-types.js";

const logger = toolsLogger.child("currency-convert");

export const CONVERT_CURRENCY_TOOL_NAME = "convert_currency";

export const convertCurrencyTool = {
    type: "function",
    function: {
        name: CONVERT_CURRENCY_TOOL_NAME,
        description:
            "Convert an amount from one currency to other currencies using current exchange rates. Use when the user asks to convert money, 'how much is X in Y', or currency conversion. Returns pre-formatted Markdown.",
        parameters: {
            type: "object",
            properties: {
                from: {
                    type: "string",
                    description: "Source currency code: USD, RUB, EUR, BTC, ETH, etc.",
                },
                amount: {
                    type: "number",
                    description: "Amount to convert",
                },
                to: {
                    type: "string",
                    description: "Optional target currency code. If not provided, converts to all available currencies.",
                },
            },
            required: ["from", "amount"],
        },
    },
} satisfies AiTool;

export const convertCurrencyToolPrompt = [
    `Currency conversion tool rules:`,
    `- Use \`${CONVERT_CURRENCY_TOOL_NAME}\` when the user asks to convert money from one currency to another.`,
    `- Use \`${CONVERT_CURRENCY_TOOL_NAME}\` for questions like "how much is X dollars in rubles", "convert 100 EUR to USD", etc.`,
    "- Never calculate currency conversions from memory — call the tool first.",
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

interface ConvertTarget {
    currency: string;
    value: number;
    amount: number;
    rate: number;
    rate_change: {
        absolute: number;
        percent: number;
        direction: string;
    };
    change: {
        absolute: number;
        percent: number;
        direction: string;
    };
    symbol: string;
    emoji: string;
}

interface ConvertResponse {
    success: boolean;
    data: Record<string, ConvertTarget>;
    actual_date: string;
    cache_used: boolean;
}

function buildConvertMarkdown(
    from: string,
    amount: number,
    targets: ConvertTarget[],
    actualDate: string,
): string {
    const lines: string[] = [];
    lines.push(`\ud83d\udcb1 *\u041a\u043e\u043d\u0432\u0435\u0440\u0442\u0430\u0446\u0438\u044f: ${amount} ${from.toUpperCase()}* (\u043d\u0430 ${actualDate})`);
    lines.push("");
    lines.push("| \u0412\u0430\u043b\u044e\u0442\u0430 | \u041a\u0443\u0440\u0441 | \u0420\u0435\u0437\u0443\u043b\u044c\u0442\u0430\u0442 |");
    lines.push("|--------|------|-----------|");

    for (const target of targets) {
        const emoji = target.emoji;
        const currency = target.currency.toUpperCase();
        const rate = target.rate.toFixed(target.rate < 1 ? 4 : 2);
        const result = target.amount.toFixed(target.amount < 1 ? 4 : 2);
        const symbol = target.symbol;
        lines.push(`| ${emoji} ${currency} | ${rate} | ${result} ${symbol} |`);
    }

    return lines.join("\n").trimEnd() + "\n";
}

export async function convertCurrency(args?: {from?: string; amount?: number; to?: string}): Promise<AiJsonObject | undefined> {
    const startedAt = Date.now();
    try {
        const from = args?.from;
        const amount = args?.amount;

        if (!from || amount === undefined || amount === null) {
            logger.info("missing required args", {from, amount});
            return undefined;
        }

        logger.info("start", {from, amount, to: args?.to});

        const response = await axios.post<ConvertResponse>(
            "https://apid.r00t.top/api/v2/currency/convert",
            {from, amount},
        );
        logger.debug("done", {duration: logger.duration(startedAt), status: response.status});

        const apiData = response.data;
        const {data, actual_date: actualDate} = apiData;

        let targets = Object.values(data);

        // Filter by target currency if provided
        if (args?.to) {
            const toLower = args.to.toLowerCase();
            targets = targets.filter(t => t.currency.toLowerCase() === toLower);
        }

        if (targets.length === 0) {
            logger.info("no conversion results");
            return {markdown: ""};
        }

        // Sort by value descending
        targets.sort((a, b) => b.value - a.value);

        const markdown = buildConvertMarkdown(from, amount, targets, actualDate);
        return {markdown};
    } catch (error) {
        logger.error("failed", {duration: logger.duration(startedAt), error: error instanceof Error ? error.message : String(error)});
        return undefined;
    }
}
