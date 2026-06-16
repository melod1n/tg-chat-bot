import type {Message} from "typescript-telegram-bot-api";
import {Command} from "../base/command.js";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {Environment} from "../common/environment.js";
import {buildAiAuditReport, replyWithTrimmedText, resolveAuditTarget} from "./ai-observability.js";
import {logError, sendErrorPlaceholder} from "../util/utils.js";

export class AIAudit extends Command {
    override command = ["aiaudit", "audit"];
    override argsMode = "optional" as const;

    override requirements = Requirements.Build(Requirement.BOT_ADMIN);

    override title = Environment.commandTitles.aiAudit;
    override description = Environment.commandDescriptions.aiAudit;

    override async execute(msg: Message, match?: RegExpExecArray | null): Promise<void> {
        try {
            const target = resolveAuditTarget(msg, match?.[3] ?? null);
            if (!target) {
                await replyWithTrimmedText(msg, "Usage: reply to a message or pass messageId, or chatId messageId.");
                return;
            }

            const text = await buildAiAuditReport(target);
            await replyWithTrimmedText(msg, text);
        } catch (error) {
            logError(error instanceof Error ? error : String(error));
            await sendErrorPlaceholder(msg).catch(logError);
        }
    }
}
