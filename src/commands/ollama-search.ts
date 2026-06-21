import {Command} from "../base/command.js";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import type {Message} from "typescript-telegram-bot-api";
import {escapeHtml, logError, replyToMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";
import {createOllamaClient, resolveAiRuntimeTarget} from "../ai/ai-runtime-target.js";
import {AiProvider} from "../model/ai-provider.js";

export class OllamaSearch extends Command {
    override command = ["s", "search"];
    override argsMode = "required" as const;

    override title = Environment.commandTitles.ollamaSearch;
    override description = Environment.commandDescriptions.ollamaSearch;

    override requirements = Requirements.Build(Requirement.BOT_ADMIN);

    override async execute(msg: Message, match?: RegExpExecArray | null): Promise<void> {
        const query = match?.[3] || "";
        if (!query || !query.length) return;

        try {
            const target = resolveAiRuntimeTarget(AiProvider.OLLAMA, "chat");
            const result = await createOllamaClient(target).webSearch({query, maxResults: 10});
            const body = (result.results ?? [])
                .map((item, index) => `${index + 1}. ${item.content}`)
                .join("\n\n");

            await replyToMessage({
                message: msg,
                text: Environment.searchResultsHeaderText + "<blockquote expandable>" + escapeHtml(body) + "</blockquote>",
                parse_mode: "HTML",
            });
        } catch (error) {
            logError(error instanceof Error ? error : String(error));
            await replyToMessage({message: msg, text: Environment.errorText}).catch(logError);
        }
    }
}
