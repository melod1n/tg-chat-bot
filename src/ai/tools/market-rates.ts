import type {AiTool} from "../tool-types.js";
import axios from "axios";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject} from "../tool-types.js";

const logger = toolsLogger.child("market-rates");

export const GET_FINANCIAL_MARKET_DATA_TOOL_NAME = "get_financial_market_data";

export const getFinancialMarketData = {
    type: "function",
    function: {
        name: GET_FINANCIAL_MARKET_DATA_TOOL_NAME,
        description:
            "Retrieve the latest exchange rates for supported currency, crypto, and precious metal pairs (via /rates/list), including 24-hour change data. Supported pairs: USD/RUB, USD/EUR, USD/KZT, USD/UAH, USD/BYN, USD/GBP, USD/CNY, USD/PLN, BTC/USD, ETH/USD, SOL/USD, TON/USD, XAU/USD, and USDT/USD. Use this tool when the user asks for current rates, currency conversion, crypto prices, gold price, or recent 24-hour movement. Returns pre-formatted Markdown.",
        parameters: {
            type: "object",
            properties: {
                pairs: {
                    type: "array",
                    items: {type: "string"},
                    description:
                        "Optional list of currency pair keys to retrieve. Supported keys: btc_to_usd, eth_to_usd, sol_to_usd, ton_to_usd, xau_to_usd, usdt_to_usd, usd_to_rub, usd_to_eur, usd_to_kzt, usd_to_uah, usd_to_byn, usd_to_gbp, usd_to_cny, usd_to_pln. If omitted or empty, all pairs are returned.",
                },
            },
            required: [],
        },
    },
} satisfies AiTool;

export const getFinancialMarketDataToolPrompt = [
    "Currency rates tool rules:",
    `- Use \`${GET_FINANCIAL_MARKET_DATA_TOOL_NAME}\` whenever the answer depends on current exchange rates, crypto prices, or gold price.`,
    `- Use \`${GET_FINANCIAL_MARKET_DATA_TOOL_NAME}\` when the user asks whether a supported asset went up or down recently.`,
    `- Use \`${GET_FINANCIAL_MARKET_DATA_TOOL_NAME}\` when the user asks for the 24-hour change, percentage change, or movement direction for a supported pair.`,
    "- Never guess current rates, prices, or 24-hour changes. Call the tool first.",
    "- Do not use this tool for unsupported pairs unless the user asks about one of the supported pairs listed below.",
    "- Do not use this tool for historical rates beyond the provided 24-hour comparison.",
    "",
    "Supported pairs:",
    "- `usd_to_rub`: USD to RUB.",
    "- `usd_to_eur`: USD to EUR.",
    "- `usd_to_kzt`: USD to KZT.",
    "- `usd_to_uah`: USD to UAH.",
    "- `usd_to_byn`: USD to BYN.",
    "- `usd_to_gbp`: USD to GBP.",
    "- `usd_to_cny`: USD to CNY.",
    "- `usd_to_pln`: USD to PLN.",
    "- `ton_to_usd`: TON to USD.",
    "- `btc_to_usd`: BTC to USD.",
    "- `eth_to_usd`: ETH to USD.",
    "- `sol_to_usd`: SOL to USD.",
    "- `xau_to_usd`: gold/XAU to USD.",
    "- `usdt_to_usd`: USDT to USD.",
    "",
    "Arguments:",
    "- Pass `pairs` to get specific rates (e.g. `[\"btc_to_usd\"]` for Bitcoin price).",
    "- Call without `pairs` to get all rates.",
    "",
    "Returned data:",
    "- The tool returns pre-formatted Markdown in a `markdown` field.",
    "- Use the returned `markdown` content directly — do NOT reformat or rebuild tables.",
    "- Two tables are included: fiat (USD → X) and crypto/metals (to USD).",
    "- The `change` column shows 24-hour movement with directional emoji (↗️, ↘️, ➡️).",
    "",
    "After the tool returns:",
    "- Paste the returned `markdown` content directly into the reply.",
    "- Do not modify or reflow the Markdown tables.",
    "- Do not expose raw tool JSON unless asked.",
].join("\n");

interface LatestRate {
    id: number;
    currencyKey: string;
    price: string;
    diff: string;
    diffPercent: string;
    direction: string;
    createdAt: string;
}

interface Stats24h {
    oldPrice: number;
    diff: number;
    percent: number;
    direction: string;
}

interface TranslationItem {
    ru: string;
    uk: string;
}

interface CurrencyItemParams {
    translation: {
        base: TranslationItem;
        target: TranslationItem;
    };
    slug: string;
}

interface CurrencyItem {
    key: string;
    name: string;
    type: string;
    source: string;
    baseCurrency: string;
    targetCurrency: string;
    symbol: string;
    emoji: string;
    params: CurrencyItemParams;
    order: number;
    enabled: boolean;
    createdAt: string;
    updatedAt: string;
    latestRate: LatestRate;
    stats24h: Stats24h;
}

interface ApiResponse {
    success: boolean;
    data: CurrencyItem[];
}

function formatRate(price: string): string {
    return parseFloat(price).toFixed(2);
}

function formatChange(stats: Stats24h): string {
    const direction = stats.direction;
    const percent = stats.percent;
    if (direction === "up") {
        if (percent !== undefined && Math.abs(percent) >= 0.05) {
            return `\u2197\ufe0f +${percent.toFixed(1)}%`; // ↗️
        }
        return "\u2197\ufe0f"; // ↗️
    }
    if (direction === "down") {
        if (percent !== undefined && Math.abs(percent) >= 0.05) {
            return `\u2198\ufe0f ${percent.toFixed(1)}%`; // ↘️
        }
        return "\u2198\ufe0f"; // ↘️
    }
    return "\u27a1\ufe0f"; // ➡️
}

function buildFiatRow(item: CurrencyItem): string {
    return `| ${item.emoji} ${item.name} | ${formatRate(item.latestRate.price)} | ${formatChange(item.stats24h)} |`;
}

function buildCryptoRow(item: CurrencyItem): string {
    return `| ${item.emoji} ${item.name} | ${formatRate(item.latestRate.price)} | ${formatChange(item.stats24h)} |`;
}

function buildMarkdown(items: CurrencyItem[]): string {
    // XAU (gold) and TON (GRAM) belong to crypto/metals section regardless of API type
    const fiatItems = items.filter(i => i.type === "fiat" && i.key !== "xau_to_usd" && i.key !== "ton_to_usd");
    const cryptoItems = items.filter(i => i.type === "crypto" || i.key === "xau_to_usd" || i.key === "ton_to_usd");

    const dateStr = new Date().toLocaleDateString("ru-RU");

    const lines: string[] = [];
    lines.push(`\ud83d\udcb1 *\u041a\u0443\u0440\u0441\u044b \u0432\u0430\u043b\u044e\u0442* (\u043d\u0430 ${dateStr})`);
    lines.push("");

    if (fiatItems.length > 0) {
        lines.push("\ud83d\udcb5 *\u0424\u0438\u0430\u0442 (USD \u2192 X)*");
        lines.push("");
        lines.push("| \u0412\u0430\u043b\u044e\u0442\u0430 | \u041a\u0443\u0440\u0441 | \u0418\u0437\u043c. 24\u0447 |");
        lines.push("|--------|------|----------|");
        for (const item of fiatItems) {
            lines.push(buildFiatRow(item));
        }
        lines.push("");
    }

    if (cryptoItems.length > 0) {
        lines.push("\ud83e\ude99 *\u041a\u0440\u0438\u043f\u0442\u0430 \u0438 \u043c\u0435\u0442\u0430\u043b\u043b\u044b (\u043a USD)*");
        lines.push("");
        lines.push("| \u0410\u043a\u0442\u0438\u0432 | \u041a\u0443\u0440\u0441 | \u0418\u0437\u043c. 24\u0447 |");
        lines.push("|-------|------|----------|");
        for (const item of cryptoItems) {
            lines.push(buildCryptoRow(item));
        }
        lines.push("");
    }

    return lines.join("\n").trimEnd() + "\n";
}

export async function getMarketRates(args?: {pairs?: string[]}): Promise<AiJsonObject | undefined> {
    const startedAt = Date.now();
    try {
        logger.info("start", {pairs: args?.pairs});
        const response = await axios.get<ApiResponse>("https://apid.r00t.top/api/v2/currency/rates/list");
        logger.debug("done", {duration: logger.duration(startedAt), status: response.status});

        const apiData = response.data;
        let items = apiData.data;

        // Filter by requested pairs if provided and non-empty
        if (args?.pairs && args.pairs.length > 0) {
            const requestedSet = new Set(args.pairs);
            items = items.filter(item => requestedSet.has(item.key));
        }

        if (items.length === 0) {
            logger.info("no pairs available");
            return {markdown: ""};
        }

        // Items are already sorted by `order` from the API — preserve order
        const markdown = buildMarkdown(items);
        return {markdown};
    } catch (error) {
        logger.error("failed", {duration: logger.duration(startedAt), error: error instanceof Error ? error.message : String(error)});
        return undefined;
    }
}
