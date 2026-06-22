import type {AiTool} from "../tool-types.js";
import axios from "axios";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject} from "../tool-types.js";

const logger = toolsLogger.child("movie");

export const GET_MOVIE_TOOL_NAME = "get_movie";

export const getMovieTool = {
    type: "function",
    function: {
        name: GET_MOVIE_TOOL_NAME,
        description:
            "Get a random movie recommendation with rating, genres, overview, and cast. Use when the user asks for a movie to watch, film recommendation, or 'what to watch'. Returns pre-formatted Markdown.",
        parameters: {
            type: "object",
            properties: {},
            required: [],
        },
    },
} satisfies AiTool;

export const getMovieToolPrompt = [
    "Movie tool rules:",
    `- Use \`${GET_MOVIE_TOOL_NAME}\` whenever the user asks for a movie recommendation, film to watch, or mentions cinema/movies.`,
    "- Call the tool without any arguments.",
    "- The tool returns pre-formatted Markdown in a `markdown` field.",
    "- Use the returned `markdown` content directly — do NOT reformat or rebuild.",
    "- If the user didn't like the movie, call the tool again for another random recommendation.",
    "- Do not expose raw tool JSON unless asked.",
].join("\n");

interface CastMember {
    name: string;
    character: string;
    profile_path?: string;
}

interface MovieResult {
    adult: boolean;
    backdrop_path?: string;
    genre_ids: number[];
    id: number;
    title: string;
    original_language: string;
    original_title: string;
    overview: string;
    popularity: number;
    poster_path: string;
    release_date: string;
    softcore: boolean;
    video: boolean;
    vote_average: number;
    vote_count: number;
    type: string;
    cast: CastMember[];
    genres: string[];
}

interface ApiResponse {
    success: boolean;
    data: {
        result: MovieResult;
    };
}

function extractYear(releaseDate: string): string {
    const match = releaseDate.match(/^(\d{4})/);
    return match?.[1] ?? "";
}

function buildMarkdown(movie: MovieResult): string {
    const year = extractYear(movie.release_date);
    const titleLine = movie.title;

    const lines: string[] = [];
    lines.push(`🎬 *${titleLine}* (${year}) ⭐ ${movie.vote_average}/10 (голосов: ${movie.vote_count})`);
    lines.push(`🎭 Жанры: ${movie.genres.join(", ")}`);
    lines.push("");
    lines.push(movie.overview);
    lines.push("");

    const castWithCharacter = movie.cast.filter(c => c.character).slice(0, 5);
    if (castWithCharacter.length > 0) {
        lines.push("👥 В ролях:");
        for (const actor of castWithCharacter) {
            lines.push(`${actor.name} — ${actor.character}`);
        }
        lines.push("");
    }

    lines.push(`🖼️ ![Постер](${movie.poster_path})`);

    return lines.join("\n");
}

export async function getRandomMovie(): Promise<AiJsonObject | undefined> {
    const startedAt = Date.now();
    try {
        logger.info("start");
        const response = await axios.get<ApiResponse>("https://apid.r00t.top/api/v2/movies");
        logger.debug("done", {duration: logger.duration(startedAt), status: response.status});

        const movie = response.data?.data?.result;
        if (!movie) {
            logger.info("no movie returned");
            return undefined;
        }
        const markdown = buildMarkdown(movie);
        return {markdown};
    } catch (error) {
        logger.error("failed", {duration: logger.duration(startedAt), error: error instanceof Error ? error.message : String(error)});
        return undefined;
    }
}
