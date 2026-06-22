import {Environment} from "../../common/environment.js";
import type {AiJsonObject, AiTool} from "../tool-types.js";
import type {ToolHandler} from "./types.js";
import {dateTimeToolPrompt, getCurrentDateTime, getCurrentDateTimeTool} from "./datetime.js";
import {shellExecute, shellExecuteTool, shellExecuteToolPrompt} from "./shell.js";
import {getWeather, getWeatherTool, weatherToolPrompt} from "./weather.js";
import {getFinancialMarketData as getFinancialMarketDataTool, getMarketRates, getFinancialMarketDataToolPrompt} from "./market-rates.js";
import {convertCurrency, convertCurrencyTool, convertCurrencyToolPrompt} from "./currency-convert.js";
import {getCurrencyHistory, getCurrencyHistoryTool, getCurrencyHistoryToolPrompt} from "./currency-history.js";
import {pythonInterpreterTool, pythonInterpreterToolPrompt, runPythonInterpreter} from "./python-interpretator.js";
import type {PYTHON_INTERPRETER_TOOL_NAME} from "./python-interpretator.js";
import {manageFiles, manageFilesTool, manageFilesToolPrompt} from "./manage-files.js";
import {executeManageMemory, manageMemoryTool, manageMemoryToolPrompt} from "./user-memory.js";
import {webSearch, webSearchTool, webSearchToolPrompt} from "./web-search.js";
import {manageNotes, manageNotesTool, manageNotesToolPrompt} from "./manage-notes.js";
import {manageUserSkills, manageUserSkillsTool, manageUserSkillsToolPrompt} from "./manage-user-skills.js";
import {managePersonas, managePersonasToolPrompt, MANAGE_PERSONAS_TOOL} from "./manage-personas.js";
import {getMovieTool, getMovieToolPrompt, getRandomMovie} from "./movie.js";
import {getMemeTool, getMemeToolPrompt, getRandomMeme} from "./meme.js";
import {getFactTool, getFactToolPrompt, getRandomFact} from "./fact.js";
import {getHolidaysTool, getHolidaysToolPrompt, getTodayHolidays} from "./holiday.js";

type LocalToolSpec = {
    tool: AiTool;
    handler: ToolHandler;
    prompt?: string;
    creatorOnly?: boolean;
    enabled?: () => boolean;
};

function parseToolNameSet(raw: string | undefined): Set<string> | undefined {
    if (!raw?.trim()) return undefined;

    const names = raw
        .split(",")
        .map(item => item.trim().toLowerCase())
        .filter(Boolean);

    return names.length ? new Set(names) : undefined;
}

function isToolAllowed(toolName: string): boolean {
    if (Environment.DISABLE_LOCAL_TOOLS) {
        return false;
    }

    const allowlist = parseToolNameSet(Environment.LOCAL_TOOL_ALLOWLIST);
    if (allowlist && !allowlist.has(toolName.toLowerCase())) {
        return false;
    }

    const denylist = parseToolNameSet(Environment.LOCAL_TOOL_DENYLIST);
    if (denylist && denylist.has(toolName.toLowerCase())) {
        return false;
    }

    return true;
}


const FILE_TOOL_ENABLED = () => Boolean(Environment.FILE_TOOLS_ROOT_DIR && Environment.ENABLE_FS_TOOLS);

const LOCAL_TOOL_SPECS: LocalToolSpec[] = [
    {tool: getCurrentDateTimeTool, handler: getCurrentDateTime, prompt: dateTimeToolPrompt},
    {tool: getFinancialMarketDataTool, handler: getMarketRates, prompt: getFinancialMarketDataToolPrompt},
    {tool: convertCurrencyTool, handler: convertCurrency, prompt: convertCurrencyToolPrompt},
    {tool: getCurrencyHistoryTool, handler: getCurrencyHistory, prompt: getCurrencyHistoryToolPrompt},
    {tool: getWeatherTool, handler: getWeather, prompt: weatherToolPrompt, enabled: () => Boolean(Environment.OPEN_WEATHER_MAP_API_KEY)},
    {tool: webSearchTool, handler: webSearch, prompt: webSearchToolPrompt, enabled: () => Boolean(Environment.BRAVE_SEARCH_API_KEY)},
    {tool: shellExecuteTool, handler: shellExecute, prompt: shellExecuteToolPrompt, creatorOnly: true, enabled: () => Environment.ENABLE_UNSAFE_EVAL},
    {tool: pythonInterpreterTool, handler: (args, context) => runPythonInterpreter(args, context?.pythonInputFiles ? {inputFiles: context.pythonInputFiles} : undefined), prompt: pythonInterpreterToolPrompt, creatorOnly: true, enabled: () => Environment.ENABLE_PYTHON_INTERPRETER},

    {tool: manageFilesTool, handler: manageFiles, prompt: manageFilesToolPrompt, enabled: FILE_TOOL_ENABLED},

    {tool: manageNotesTool, handler: manageNotes, prompt: manageNotesToolPrompt},
    {tool: manageUserSkillsTool, handler: manageUserSkills, prompt: manageUserSkillsToolPrompt},
    {tool: MANAGE_PERSONAS_TOOL, handler: managePersonas as ToolHandler, prompt: managePersonasToolPrompt},

    {tool: manageMemoryTool, handler: (args, context) => executeManageMemory(args as AiJsonObject & {userId?: number}, context), prompt: manageMemoryToolPrompt},
    {tool: getMovieTool, handler: getRandomMovie, prompt: getMovieToolPrompt},
    {tool: getMemeTool, handler: getRandomMeme, prompt: getMemeToolPrompt},
    {tool: getFactTool, handler: getRandomFact, prompt: getFactToolPrompt},
    {tool: getHolidaysTool, handler: getTodayHolidays, prompt: getHolidaysToolPrompt},
];

function getEnabledLocalToolSpecs(forCreator?: boolean): LocalToolSpec[] {
    if (Environment.DISABLE_LOCAL_TOOLS) {
        return [];
    }

    return LOCAL_TOOL_SPECS.filter(spec => {
        if (spec.enabled && !spec.enabled()) {
            return false;
        }

        if (!isToolAllowed(spec.tool.function.name)) {
            return false;
        }

        if (spec.creatorOnly && !forCreator) {
            return false;
        }

        return true;
    });
}

export const getTools = (forCreator?: boolean) => getEnabledLocalToolSpecs(forCreator).map(spec => spec.tool);

export const getToolHandlers = () => Object.fromEntries(
    getEnabledLocalToolSpecs(true).map(spec => [spec.tool.function.name, spec.handler]),
);

export function getToolPrompts(toolNames: string[]): string[] {
    if (Environment.DISABLE_LOCAL_TOOLS) {
        return [];
    }

    const prompts = new Set<string>();
    const toolNameSet = new Set(toolNames);

    for (const spec of getEnabledLocalToolSpecs(true)) {
        if (spec.prompt && toolNameSet.has(spec.tool.function.name)) {
            prompts.add(spec.prompt);
        }
    }

    return [...prompts];
}
