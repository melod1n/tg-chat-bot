import type {AiTool} from "../tool-types.js";
import axios from "axios";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject} from "../tool-types.js";

const logger = toolsLogger.child("market-rates");

export const GET_FINANCIAL_MARKET_DATA_TOOL_NAME = "get_financial_market_data";

const SUPPORTED_PAIRS = [
    // Fiat pairs (sorted first in output)
    "usd_to_rub",
    "usd_to_eur",
    "usd_to_kzt",
    "usd_to_uah",
    "usd_to_byn",
    "usd_to_gbp",
    "usd_to_cny",
    "usd_to_pln",
    // Crypto and metals (sorted after fiat in output)
    "btc_to_usd",
    "eth_to_usd",
    "sol_to_usd",
    "ton_to_usd",
    "xau_to_usd",
    "usdt_to_usd",
] as const;

const FIAT_PAIRS = new Set([
    "usd_to_rub",
    "usd_to_eur",
    "usd_to_kzt",
    "usd_to_uah",
    "usd_to_byn",
    "usd_to_gbp",
    "usd_to_cny",
    "usd_to_pln",
]);

const FIAT_DISPLAY: Record<string, {flag: string; label: string}> = {
    usd_to_rub: {flag: "🇷🇺", label: "USD/RUB"},
    usd_to_eur: {flag: "🇪🇺", label: "USD/EUR"},
    usd_to_kzt: {flag: "🇰🇿", label: "USD/KZT"},
    usd_to_uah: {flag: "🇺🇦", label: "USD/UAH"},
    usd_to_byn: {flag: "🇧🇾", label: "USD/BYN"},
    usd_to_gbp: {flag: "🇬🇧", label: "USD/GBP"},
    usd_to_cny: {flag: "🇨🇳", label: "USD/CNY"},
    usd_to_pln: {flag: "🇵🇱", label: "USD/PLN"},
};

// Maps pair keys to the currency_symbols code for emoji lookup.
// GRAM in currency_symbols corresponds to TON display.
const CRYPTO_DISPLAY: Record<string, {code: string; label: string}> = {
    btc_to_usd: {code: "BTC", label: "BTC"},
    eth_to_usd: {code: "ETH", label: "ETH"},
    sol_to_usd: {code: "SOL", label: "SOL"},
    ton_to_usd: {code: "GRAM", label: "TON"},
    xau_to_usd: {code: "XAU", label: "XAU"},
    usdt_to_usd: {code: "USDT", label: "USDT"},
};

export const getFinancialMarketData = {
    type: "function",
    function: {
        name: GET_FINANCIAL_MARKET_DATA_TOOL_NAME,
        description:
            "Retrieve the latest exchange rates for supported currency, crypto, and precious metal pairs, including 24-hour change data when available. Supported pairs: USD/RUB, USD/EUR, USD/KZT, USD/UAH, USD/BYN, USD/GBP, USD/CNY, USD/PLN, TON/USD, BTC/USD, ETH/USD, SOL/USD, XAU/USD, and USDT/USD. Use this tool when the user asks for current rates, currency conversion, crypto prices, gold price, or recent 24-hour movement. Returns pre-formatted Markdown.",
        parameters: {
            type: "object",
            properties: {
                pairs: {
                    type: "array",
                    items: {type: "string"},
                    description:
                        "Optional list of pair names to retrieve. Supported pairs: btc_to_usd, eth_to_usd, sol_to_usd, ton_to_usd, xau_to_usd, usdt_to_usd, usd_to_rub, usd_to_eur, usd_to_kzt, usd_to_uah, usd_to_byn, usd_to_gbp, usd_to_cny, usd_to_pln. If omitted or empty, all pairs are returned.",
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

interface RateData {
    rate: number;
    change?: {
        absolute: number;
        percent: number;
        direction: string;
    };
}

interface ApiData {
    [pair: string]: RateData;
}

interface CurrencySymbolInfo {
    symbol: string;
    emoji: string;
    name: string;
    code: string;
}

interface ApiResponse {
    success: boolean;
    data: ApiData;
    currency_symbols: Record<string, CurrencySymbolInfo>;
    actual_date: string;
    cache_used: boolean;
    has_24h_comparison: boolean;
}

function sortPairs(pairKeys: string[]): string[] {
    const fiat = pairKeys.filter(k => FIAT_PAIRS.has(k));
    const crypto = pairKeys.filter(k => !FIAT_PAIRS.has(k));
    return [...fiat, ...crypto];
}

function formatRate(rate: number): string {
    return rate.toFixed(2);
}

function formatChange(change: RateData["change"]): string {
    if (!change) {
        return "\u27a1\ufe0f"; // ➡️
    }
    const direction = change.direction;
    const percent = change.percent;
    if (direction === "up") {
        if (percent !== undefined && percent !== 0) {
            return `\u2197\ufe0f +${percent.toFixed(1)}%`; // ↗️
        }
        return "\u2197\ufe0f"; // ↗️
    }
    if (direction === "down") {
        if (percent !== undefined && percent !== 0) {
            return `\u2198\ufe0f ${percent.toFixed(1)}%`; // ↘️
        }
        return "\u2198\ufe0f"; // ↘️
    }
    return "\u27a1\ufe0f"; // ➡️
}

function buildFiatRow(pair: string, data: RateData): string {
    const display = FIAT_DISPLAY[pair];
    if (!display) return "";
    return `| ${display.flag} ${display.label} | ${formatRate(data.rate)} | ${formatChange(data.change)} |`;
}

function buildCryptoRow(pair: string, data: RateData, currencySymbols: Record<string, CurrencySymbolInfo>): string {
    const display = CRYPTO_DISPLAY[pair];
    if (!display) return "";
    const symbolInfo = currencySymbols[display.code];
    const emoji = symbolInfo?.emoji ?? display.label;
    return `| ${emoji} ${display.label} | ${formatRate(data.rate)} | ${formatChange(data.change)} |`;
}

function buildMarkdown(
    pairs: string[],
    data: ApiData,
    actualDate: string,
    has24hComparison: boolean,
    currencySymbols: Record<string, CurrencySymbolInfo>,
): string {
    const sortedPairs = sortPairs(pairs);
    const fiatPairs = sortedPairs.filter(k => FIAT_PAIRS.has(k));
    const cryptoPairs = sortedPairs.filter(k => !FIAT_PAIRS.has(k));

    const lines: string[] = [];
    lines.push(`\ud83d\udcb1 *\u041a\u0443\u0440\u0441\u044b \u0432\u0430\u043b\u044e\u0442* (\u043d\u0430 ${actualDate})`);
    lines.push("");

    if (fiatPairs.length > 0) {
        lines.push("\ud83d\udcb5 *\u0424\u0438\u0430\u0442 (USD \u2192 X)*");
        lines.push("");
        lines.push("| \u0412\u0430\u043b\u044e\u0442\u0430 | \u041a\u0443\u0440\u0441 | \u0418\u0437\u043c. 24\u0447 |");
        lines.push("|--------|------|----------|");
        for (const pair of fiatPairs) {
            const rateData = data[pair];
            if (!rateData) continue;
            const row = buildFiatRow(pair, rateData);
            if (row) lines.push(row);
        }
        lines.push("");
    }

    if (cryptoPairs.length > 0) {
        lines.push("\ud83e\ude99 *\u041a\u0440\u0438\u043f\u0442\u0430 \u0438 \u043c\u0435\u0442\u0430\u043b\u043b\u044b (\u043a USD)*");
        lines.push("");
        lines.push("| \u0410\u043a\u0442\u0438\u0432 | \u041a\u0443\u0440\u0441 | \u0418\u0437\u043c. 24\u0447 |");
        lines.push("|-------|------|----------|");
        for (const pair of cryptoPairs) {
            const rateData = data[pair];
            if (!rateData) continue;
            const row = buildCryptoRow(pair, rateData, currencySymbols);
            if (row) lines.push(row);
        }
        lines.push("");
    }

    if (!has24hComparison) {
        lines.push("(24\u0447 \u0441\u0440\u0430\u0432\u043d\u0435\u043d\u0438\u0435 \u043d\u0435\u0434\u043e\u0441\u0442\u0443\u043f\u043d\u043e)");
    }

    return lines.join("\n").trimEnd() + "\n";
}

export async function getMarketRates(args?: {pairs?: string[]}): Promise<AiJsonObject | undefined> {
    const startedAt = Date.now();
    try {
        logger.info("start", {pairs: args?.pairs});
        const response = await axios.get<ApiResponse>("https://apid.r00t.top/api/v2/currency/rates");
        logger.debug("done", {duration: logger.duration(startedAt), status: response.status});

        const apiData = response.data;
        const {data, actual_date: actualDate, currency_symbols: currencySymbols, has_24h_comparison: has24hComparison} = apiData;

        let pairKeys = Object.keys(data);

        // Filter by requested pairs if provided and non-empty
        if (args?.pairs && args.pairs.length > 0) {
            const requestedSet = new Set(args.pairs);
            pairKeys = pairKeys.filter(k => requestedSet.has(k));
        }

        if (pairKeys.length === 0) {
            logger.info("no pairs available");
            return {markdown: ""};
        }

        const markdown = buildMarkdown(pairKeys, data, actualDate, has24hComparison, currencySymbols);
        return {markdown};
    } catch (error) {
        logger.error("failed", {duration: logger.duration(startedAt), error: error instanceof Error ? error.message : String(error)});
        return undefined;
    }
}
