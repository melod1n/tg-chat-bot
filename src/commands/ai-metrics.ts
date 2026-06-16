import type {Message} from "typescript-telegram-bot-api";
import {Command} from "../base/command.js";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {Environment} from "../common/environment.js";
import {buildAiMetricsReport, replyWithTrimmedText} from "./ai-observability.js";
import {logError, sendErrorPlaceholder} from "../util/utils.js";

export class AIMetrics extends Command {
    override command = ["aimetrics", "metrics"];
    override argsMode = "none" as const;

    override requirements = Requirements.Build(Requirement.BOT_ADMIN);

    override title = Environment.commandTitles.aiMetrics;
    override description = Environment.commandDescriptions.aiMetrics;

    override async execute(msg: Message): Promise<void> {
        try {
            const text = await buildAiMetricsReport();
            await replyWithTrimmedText(msg, text);
        } catch (error) {
            logError(error instanceof Error ? error : String(error));
            await sendErrorPlaceholder(msg).catch(logError);
        }
    }
}
