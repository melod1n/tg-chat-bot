import type {BoundaryValue} from "../common/boundary-types.js";

export type ToolRankerExample = {
    user: string;
    toolNames: string[];
    note?: string;
};

export type ToolRankerToolInfo = {
    name: string;
    description: string;
    rankerHint: string;
    examples?: ToolRankerExample[];
};

const tool = (
    name: string,
    description: string,
    rankerHint: string,
    examples: ToolRankerExample[] = [],
): ToolRankerToolInfo => ({
    name,
    description,
    rankerHint,
    examples: examples.length ? examples : undefined,
});

const example = (user: string, toolNames: string[], note?: string): ToolRankerExample => ({
    user,
    toolNames,
    note,
});

export const TOOL_RANKER_TOOL_INFOS = {
    no_tool: tool(
        "no_tool",
        "No tool action is needed.",
        "Use for normal answers, explanations, advice, planning, code writing without execution, rewriting, translation, and general conversation.",
        [
            example("объясни docker volumes", ["no_tool"]),
            example("напиши промпт для Claude", ["no_tool"]),
            example("как лучше спроектировать эту архитектуру?", ["no_tool"]),
        ],
    ),
    get_datetime: tool(
        "get_datetime",
        "Get the current date, time, or timezone-aware moment.",
        "Use for current date/time, today/tomorrow/yesterday, timezone-aware time, and calculations based on the current moment.",
        [
            example("какое сегодня число?", ["get_datetime"]),
            example("который час?", ["get_datetime"]),
            example("что будет через 10 дней?", ["get_datetime"]),
        ],
    ),
    get_financial_market_data: tool(
        "get_financial_market_data",
        "Get current market, price, currency, crypto, or ticker data.",
        "Use ONLY for explicit market/price/ticker/currency/crypto/commodity/index queries. Do NOT use for general internet lookup, documentation, product info, public facts, or anything that is not a market price or ticker.",
        [
            example("сколько сейчас BTC?", ["get_financial_market_data"]),
            example("курс USD/RUB", ["get_financial_market_data"]),
            example("цена золота сейчас", ["get_financial_market_data"]),
        ],
    ),
    get_weather: tool(
        "get_weather",
        "Get current weather or forecast data.",
        "Use for weather, rain, snow, wind, temperature, forecast, and weather-dependent planning.",
        [
            example("погода завтра", ["get_weather"]),
            example("будет дождь сегодня?", ["get_weather"]),
            example("можно сегодня на велике?", ["get_weather"]),
        ],
    ),
    manage_files: tool(
        "manage_files",
        "All local file system operations: read, write, search, edit, create directories, copy, move, delete, send as attachment, and chunked writing.",
        "Use manage_files for any operation that touches the local filesystem. For reading: action=read. For listing: action=list. For searching: action=search. For creating: action=create. For editing: action=edit or action=update. For directories: action=mkdir/copy/move/delete. For attachments: action=send. For large files: action=begin_write/write_chunk/finish_write.",
        [
            example("прочитай src/index.ts", ["manage_files"]),
            example("покажи структуру проекта", ["manage_files"]),
            example("найди где используется sendMessage", ["manage_files"]),
            example("создай README.md", ["manage_files"]),
            example("переименуй файл", ["manage_files"]),
            example("удали папку dist", ["manage_files"]),
            example("пришли мне этот файл", ["manage_files"]),
            example("скопируй config.example.json в config.json", ["manage_files"]),
            example("создай большой markdown отчёт", ["manage_files"]),
        ],
    ),
    manage_memory: tool(
        "manage_memory",
        "Manage persistent per-user memory — remember facts about the user (user.md) and assistant instructions (system.md).",
        "Use for reading/writing/deleting user or system memory. For read: action=read. For new facts: action=add. For removal: action=remove. For full rewrite: action=replace. For file deletion: action=delete. Scope=user for user facts, scope=system for assistant instructions.",
        [
            example("что ты обо мне знаешь?", ["manage_memory"]),
            example("запомни что я живу в Москве", ["manage_memory"]),
            example("забудь про мой день рождения", ["manage_memory"]),
            example("запомни мой любимый цвет", ["manage_memory"]),
            example("удали все что знаешь обо мне", ["manage_memory"]),
        ],
    ),
    manage_personas: tool(
        "manage_personas",
        "Manage AI personas — list, activate, deactivate, get, create, update, delete personas.",
        "Use for persona management: activate a persona, see available personas, create or edit user personas, or check current active persona.",
        [
            example("активируй persona developer", ["manage_personas"]),
            example("какие persona доступны?", ["manage_personas"]),
            example("создай persona мой-эксперт", ["manage_personas"]),
            example("удали persona тест", ["manage_personas"]),
        ],
    ),

    shell_execute: tool(
        "shell_execute",
        "Run shell commands in the workspace environment.",
        "Use for terminal commands, tests, builds, docker, git, npm, pnpm, bun, gradle, diagnostics, logs, install commands, or system inspection.",
        [
            example("запусти npm test", ["shell_execute"]),
            example("собери проект", ["shell_execute"]),
            example("проверь docker logs", ["shell_execute"]),
        ],
    ),
    local_python_interpreter: tool(
        "local_python_interpreter",
        "Execute local Python code for calculations, charting, visualization, and file generation.",
        "Use for local Python execution, calculations, plotting charts from inline numeric data, visualizing provided values or series, generating diagrams from user-provided numbers, and local file/image generation. For charts, the assistant must call the actual tool, not print a textual local_python_interpreter({...}) or local_python_interpreter{...} call.",
        [
            example("выполни этот python код", ["local_python_interpreter"]),
            example("посчитай это питоном", ["local_python_interpreter"]),
            example("напиши и запусти python скрипт", ["local_python_interpreter"]),
            example("построй график квартальных продаж Q1 120 Q2 1250 Q3 1230 Q4 5012", ["local_python_interpreter"]),
            example("сделай столбчатую диаграмму по этим числам", ["local_python_interpreter"]),
            example("визуализируй ряд значений", ["local_python_interpreter"]),
        ],
    ),
    code_interpreter: tool(
        "code_interpreter",
        "Run sandboxed code and data analysis.",
        "Use for sandboxed analysis of uploaded files, CSVs, tables, and archives, plus generated reports. Prefer this for file-based analysis, not general local charting from inline numeric values.",
        [
            example("проанализируй CSV", ["code_interpreter"]),
            example("построй график", ["code_interpreter"]),
            example("обработай архив", ["code_interpreter"]),
        ],
    ),
    image_generation: tool(
        "image_generation",
        "Generate or edit an image.",
        "Use when the user asks to generate, create, edit, transform, restyle, enhance, remove, add, replace, recolor, upscale, or alter an image.",
        [
            example("сделай его лысым", ["image_generation"]),
            example("убери фон", ["image_generation"]),
            example("сделай в стиле аниме", ["image_generation"]),
        ],
    ),
    web_search: tool(
        "web_search",
        "Search the public web for current, recent, or external information.",
        "Use for internet lookup, current/public/external information, documentation lookup, verification of public facts, links, comparisons, news, and general web search. Use when the assistant is unsure about an external factual claim, or when the user says 'в инете посмотри', 'проверь в интернете', or 'найди в сети'.",
        [
            example("какая сейчас актуальная версия android?", ["web_search"]),
            example("какая последняя версия Android?", ["web_search"]),
            example("я не знаю, проверь в интернете", ["web_search"]),
            example("найди документацию по Ktor", ["web_search"]),
            example("найди актуальную документацию OpenAI API", ["web_search"]),
            example("проверь, вышел ли Kotlin 2.3", ["web_search"]),
            example("какие сейчас цены на VPS?", ["web_search"]),
        ],
    ),
    file_search: tool(
        "file_search",
        "Search uploaded documents or indexed vector-store files.",
        "Use for uploaded documents, vector stores, PDFs/docs already indexed or attached to the assistant context.",
        [
            example("найди в моих документах про MCP", ["file_search"]),
            example("что в загруженном PDF написано про оплату?", ["file_search"]),
            example("поищи в базе знаний", ["file_search"]),
        ],
    ),
} as const satisfies Record<string, ToolRankerToolInfo>;

export type ToolRankerToolName = keyof typeof TOOL_RANKER_TOOL_INFOS;

function isString(value: BoundaryValue): value is string {
    return typeof value === "string";
}

function normalizeToolNames(names: readonly string[]): string[] {
    const unique: string[] = [];

    for (const name of names) {
        if (!name || unique.includes(name)) {
            continue;
        }

        unique.push(name);
    }

    return unique;
}

function extractJsonCandidate(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) {
        return "";
    }

    const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenced?.[1]) {
        return fenced[1].trim();
    }

    const firstObjectStart = trimmed.indexOf("{");
    const lastObjectEnd = trimmed.lastIndexOf("}");
    if (firstObjectStart !== -1 && lastObjectEnd !== -1 && lastObjectEnd > firstObjectStart) {
        return trimmed.slice(firstObjectStart, lastObjectEnd + 1).trim();
    }

    const firstArrayStart = trimmed.indexOf("[");
    const lastArrayEnd = trimmed.lastIndexOf("]");
    if (firstArrayStart !== -1 && lastArrayEnd !== -1 && lastArrayEnd > firstArrayStart) {
        return trimmed.slice(firstArrayStart, lastArrayEnd + 1).trim();
    }

    return trimmed;
}

function parseSelectionValue(value: BoundaryValue): string[] {
    if (typeof value === "string") {
        return [value];
    }

    if (Array.isArray(value)) {
        return value.filter(isString);
    }

    if (value !== null && typeof value === "object") {
        const rawToolNames = (value as Record<string, BoundaryValue>).toolNames;
        return parseSelectionValue(rawToolNames as BoundaryValue);
    }

    return [];
}

function asOptionalString(value: BoundaryValue): string | undefined {
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function isRecord(value: BoundaryValue): value is Record<string, BoundaryValue> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toolNamesFromTool(tool: BoundaryValue): string[] {
    if (!isRecord(tool)) {
        return [];
    }

    const functionValue = isRecord(tool.function) ? tool.function : undefined;
    const directName = functionValue?.name ?? tool.name ?? (typeof tool.type === "string" && tool.type !== "function" ? tool.type : undefined);
    const name = asOptionalString(directName);

    return name ? [name] : [];
}

function fallbackToolInfoFromTool(toolValue: BoundaryValue, name: string): ToolRankerToolInfo | undefined {
    if (!isRecord(toolValue)) return undefined;

    const fn = isRecord(toolValue.function) ? toolValue.function : undefined;
    const description = asOptionalString(fn?.description ?? toolValue.description)
        ?? `Tool ${name}.`;

    return tool(
        name,
        description,
        "Use when the tool description matches the user's request.",
    );
}

export function getToolRankerToolInfo(name: string): ToolRankerToolInfo | undefined {
    return TOOL_RANKER_TOOL_INFOS[name as ToolRankerToolName];
}

export function getToolRankerToolInfos(names: readonly string[]): ToolRankerToolInfo[] {
    return normalizeToolNames(names)
        .map(name => getToolRankerToolInfo(name))
        .filter((tool): tool is ToolRankerToolInfo => !!tool);
}

export function getToolRankerAvailableToolInfos(availableTools: readonly BoundaryValue[]): ToolRankerToolInfo[] {
    const infos = new Map<string, ToolRankerToolInfo>();

    infos.set("no_tool", TOOL_RANKER_TOOL_INFOS.no_tool);

    for (const tool of availableTools) {
        for (const name of toolNamesFromTool(tool)) {
            if (infos.has(name)) continue;

            const known = getToolRankerToolInfo(name);
            const fallback = fallbackToolInfoFromTool(tool, name);
            if (known) {
                infos.set(name, known);
            } else if (fallback) {
                infos.set(name, fallback);
            }
        }
    }

    return [...infos.values()];
}

function renderToolLine(tool: ToolRankerToolInfo, compact: boolean): string {
    if (compact) {
        return `- ${tool.name}: ${tool.rankerHint}`;
    }

    return `- ${tool.name}: ${tool.description}\n  ${tool.rankerHint}`;
}

function renderExamples(tool: ToolRankerToolInfo, maxExamplesPerTool: number): string[] {
    if (!tool.examples?.length || maxExamplesPerTool <= 0) {
        return [];
    }

    return tool.examples.slice(0, maxExamplesPerTool).flatMap(example => {
        const lines = [
            `User: ${JSON.stringify(example.user)}`,
        ];

        if (example.note?.trim()) {
            lines.push(`Note: ${example.note.trim()}`);
        }

        lines.push(JSON.stringify({toolNames: example.toolNames}));
        return lines;
    });
}

function buildPriorityLines(tools: readonly ToolRankerToolInfo[]): string[] {
    const names = new Set(tools.map(tool => tool.name));
    const lines: string[] = [];

    const pushIfAvailable = (name: string, line: string): void => {
        if (names.has(name)) {
            lines.push(`- ${line}`);
        }
    };

    pushIfAvailable("get_datetime", "current date/time -> get_datetime");
    pushIfAvailable("get_financial_market_data", "real current/recent market prices, currency, crypto, stocks -> get_financial_market_data");
    pushIfAvailable("get_weather", "weather or forecast -> get_weather");
    pushIfAvailable("image_generation", "image creation or editing -> image_generation");
    pushIfAvailable("file_search", "uploaded/vector documents -> file_search");
    pushIfAvailable("manage_files", "local filesystem operations (read/write/search/edit/dirs/attachments) -> manage_files");
    pushIfAvailable("manage_memory", "user memory or assistant memory operations (remember/forget/inspect) -> manage_memory");
    pushIfAvailable("shell_execute", "terminal commands, builds, tests, git, docker -> shell_execute");
    pushIfAvailable("local_python_interpreter", "explicit Python execution or charting/visualization from inline data -> local_python_interpreter");
    pushIfAvailable("code_interpreter", "sandbox/file analysis for uploaded data, CSVs, or archives -> code_interpreter");

    return lines;
}

function buildRulesSection(availableToolNames: readonly string[]): string[] {
    const names = new Set(availableToolNames);
    const rules: string[] = [
        "You are a tool router, not an answering model.",
        "Your only job is to select the minimal set of tools needed for the user's latest request.",
        "Return ONLY valid JSON: {\"toolNames\":[\"tool1\",\"tool2\"]}",
        "No explanations.",
        "No markdown.",
        "No arguments.",
        "Use only tool names from Available tools.",
        "Never write tool calls as text. Select tools by name only.",
        "If no tool is needed, return {\"toolNames\":[\"no_tool\"]}.",
        "Pick the smallest correct tool set.",
        "Prefer specialized tools over generic tools.",
        "Use multiple tools only when the request likely needs a combination of capabilities.",
        "Be extra careful with destructive tools.",
    ];

    if (names.has("web_search")) {
        rules.push("If web_search is available and the user asks for current, public, or external information, choose web_search.");
        rules.push("If web_search is available and the assistant is unsure about an external factual claim, choose web_search.");
        rules.push("Do not answer that you lack access to current information when web_search is available.");
        rules.push("When the user asks to search the internet or verify current public information, choose web_search, not market data.");
    } else {
        rules.push("If web_search is unavailable and current/public/external information cannot be verified with another available specialized tool, choose no_tool so the assistant can honestly say it cannot verify.");
    }

    if (names.has("get_financial_market_data")) {
        rules.push("Do not use get_financial_market_data for general internet lookup, documentation, product info, or public facts that are not market prices or tickers.");
    }

    if (names.has("manage_files")) {
        rules.push("manage_files.delete only when the user clearly asks to delete or remove something.");
        rules.push("manage_files.edit for targeted file edits. manage_files.update for full file replacement.");
    }

    return rules;
}

export function buildToolRankerSystemPrompt(params: {
    availableTools: ToolRankerToolInfo[];
    includeExamples?: boolean;
    maxExamplesPerTool?: number;
    compact?: boolean;
}): string {
    const includeExamples = params.includeExamples ?? false;
    const maxExamplesPerTool = Math.max(0, params.maxExamplesPerTool ?? 1);
    const compact = params.compact ?? true;
    const availableTools = params.availableTools;
    const availableToolNames = availableTools.map(tool => tool.name);

    const sections: string[] = [
        ...buildRulesSection(availableToolNames),
        "",
        "Available tools:",
        ...availableTools.map(tool => renderToolLine(tool, compact)),
    ];

    const priorityLines = buildPriorityLines(availableTools);
    if (priorityLines.length) {
        sections.push("", "Priority:", ...priorityLines);
    }

    if (includeExamples) {
        const exampleLines = availableTools.flatMap(tool => renderExamples(tool, maxExamplesPerTool));
        if (exampleLines.length) {
            sections.push("", "Examples:", ...exampleLines);
        }
    }

    sections.push("", "Return ONLY JSON.");
    return sections.join("\n");
}

export function sanitizeToolRankerResult(params: {
    raw: string;
    availableToolNames: readonly string[];
}): string[] {
    const raw = params.raw.trim();
    if (!raw) {
        return ["no_tool"];
    }

    const candidate = extractJsonCandidate(raw);
    let parsed: BoundaryValue;

    try {
        parsed = JSON.parse(candidate) as BoundaryValue;
    } catch {
        return ["no_tool"];
    }

    const availableToolNames = new Set(params.availableToolNames.filter(Boolean));
    const selected: string[] = [];

    for (const name of normalizeToolNames(parseSelectionValue(parsed))) {
        if (name === "no_tool") {
            selected.push(name);
            continue;
        }

        if (availableToolNames.has(name)) {
            selected.push(name);
        }
    }

    const deduped = normalizeToolNames(selected);
    const withoutNoTool = deduped.filter(name => name !== "no_tool");

    return withoutNoTool.length > 0 ? withoutNoTool : ["no_tool"];
}
