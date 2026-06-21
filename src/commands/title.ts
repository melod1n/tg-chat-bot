import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {logError, oldReplyToMessage} from "../util/utils.js";
import {bot} from "../index.js";
import {enqueueTelegramApiCall} from "../util/telegram-api-queue.js";
import {Environment} from "../common/environment.js";

export class Title extends Command {
    override command = "title";
    override argsMode = "required" as const;

    override title = Environment.commandTitles.title;
    override description = Environment.commandDescriptions.title;

    override requirements = Requirements.Build(
        Requirement.BOT_ADMIN,
        Requirement.CHAT,
        Requirement.CHAT_ADMIN,
        Requirement.BOT_CHAT_ADMIN
    );

    override async execute(msg: Message, match?: RegExpExecArray): Promise<void> {
        const title = (match?.[3] ?? "").trim();
        if (title.length === 0) {
            await oldReplyToMessage(msg, Environment.titleMissingText).catch(logError);
            return;
        }

        await enqueueTelegramApiCall(
            () => bot.setChatTitle({chat_id: msg.chat.id, title: title}),
            {method: "setChatTitle", chatId: msg.chat.id, chatType: msg.chat.type}
        ).catch(logError);
    }
}
