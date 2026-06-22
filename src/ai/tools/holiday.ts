import type {AiTool} from "../tool-types.js";
import axios from "axios";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject} from "../tool-types.js";

const logger = toolsLogger.child("holiday");

export const GET_HOLIDAYS_TOOL_NAME = "get_holidays";

export const getHolidaysTool = {
    type: "function",
    function: {
        name: GET_HOLIDAYS_TOOL_NAME,
        description:
            "Get holidays, historical events, and notable birthdays. Use when the user asks 'what holiday is today', 'what day is today', 'what holidays are upcoming', or about holidays/events. Supports both 'today' and 'upcoming' modes. Returns pre-formatted Markdown.",
        parameters: {
            type: "object",
            properties: {
                type: {
                    type: "string",
                    enum: ["today", "upcoming"],
                    description: "Type of holidays to fetch: 'today' for today's holidays + events + birthdays, 'upcoming' for upcoming holidays list. Defaults to 'today'.",
                },
            },
            required: [],
        },
    },
} satisfies AiTool;

export const getHolidaysToolPrompt = [
    "Holidays tool rules:",
    `- Use \`${GET_HOLIDAYS_TOOL_NAME}\` whenever the user asks about today's holidays, какой сегодня праздник, что за день сегодня, or what day is today.`,
    "- Pass `type: \"upcoming\"` to get the list of upcoming holidays.",
    "- Pass `type: \"today\"` (or omit) for today's full holiday data.",
    "- The tool returns pre-formatted Markdown in a `markdown` field.",
    "- Use the returned `markdown` content directly — do NOT reformat or rebuild.",
    "- Do not expose raw tool JSON unless asked.",
].join("\n");

interface HolidayItem {
    name: string;
}

interface HistoricalEvent {
    year: number;
    description: string;
}

interface Birthday {
    year: number;
    description: string;
}

interface HolidayResult {
    status: string;
    date: string;
    date_formatted: string;
    day: string;
    language: string;
    description: string;
    holidays: HolidayItem[];
    historical_events: HistoricalEvent[];
    birthdays: Birthday[];
    signs?: {text: string}[];
    prohibitions?: {text: string}[];
    count: number;
    cached_at: string;
}

interface ApiResponse {
    status: string;
    date: string;
    date_formatted: string;
    day: string;
    language: string;
    description: string;
    holidays: HolidayItem[];
    historical_events: HistoricalEvent[];
    birthdays: Birthday[];
    signs?: {text: string}[];
    prohibitions?: {text: string}[];
    count: number;
    cached_at: string;
}

interface UpcomingHoliday {
    name: string;
    is_primary: boolean;
    description: string;
}

interface UpcomingApiResponse {
    status: string;
    data: UpcomingHoliday[];
}

function trimDescription(description: string): string {
    // Take only the first paragraph — up to the first blank line or the first sentence
    // about a specific holiday that starts a new section.
    const firstParagraphEnd = description.indexOf("\n\n");
    if (firstParagraphEnd !== -1) {
        return description.slice(0, firstParagraphEnd).trim();
    }
    return description.trim();
}

function buildMarkdown(data: HolidayResult): string {
    const lines: string[] = [];

    lines.push(`📅 *${data.date_formatted}* (${data.day})`);
    lines.push("");
    lines.push(trimDescription(data.description));
    lines.push("");

    lines.push(`🎉 *Праздники сегодня (${data.count}):*`);
    for (const holiday of data.holidays) {
        lines.push(`• ${holiday.name}`);
    }
    lines.push("");

    if (data.historical_events.length > 0) {
        lines.push("📜 *Исторические события:*");
        for (const event of data.historical_events.slice(0, 5)) {
            lines.push(`• ${event.year} — ${event.description}`);
        }
        lines.push("");
    }

    if (data.birthdays.length > 0) {
        lines.push("🎂 *Дни рождения:*");
        for (const birthday of data.birthdays.slice(0, 5)) {
            lines.push(`• ${birthday.year} — ${birthday.description}`);
        }
        lines.push("");
    }

    return lines.join("\n").trimEnd() + "\n";
}

function buildUpcomingMarkdown(data: UpcomingHoliday[]): string {
    const lines: string[] = [];
    lines.push("🔜 *Ближайшие праздники:*");
    lines.push("");
    for (const h of data) {
        lines.push(`• ${h.name}`);
    }
    return lines.join("\n").trimEnd() + "\n";
}

export async function getHolidays(args?: {type?: "today" | "upcoming"}): Promise<AiJsonObject | undefined> {
    const startedAt = Date.now();
    try {
        if (args?.type === "upcoming") {
            logger.info("start upcoming");
            const response = await axios.get<UpcomingApiResponse>("https://apid.r00t.top/api/v2/holidays/upcoming");
            logger.debug("done upcoming", {duration: logger.duration(startedAt), status: response.status});

            const data = response.data;
            if (!data?.data) {
                logger.info("no upcoming holiday data returned");
                return undefined;
            }
            const markdown = buildUpcomingMarkdown(data.data);
            return {markdown};
        }

        logger.info("start");
        const response = await axios.get<ApiResponse>("https://apid.r00t.top/api/v2/holidays/today");
        logger.debug("done", {duration: logger.duration(startedAt), status: response.status});

        const data = response.data;
        if (!data) {
            logger.info("no holiday data returned");
            return undefined;
        }
        const markdown = buildMarkdown(data);
        return {markdown};
    } catch (error) {
        logger.error("failed", {duration: logger.duration(startedAt), error: error instanceof Error ? error.message : String(error)});
        return undefined;
    }
}
