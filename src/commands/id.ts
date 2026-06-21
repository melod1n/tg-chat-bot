import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {logError, oldReplyToMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";

export class Id extends Command {
    override title = Environment.commandTitles.id;
    override description = Environment.commandDescriptions.id;

    override async execute(msg: Message): Promise<void> {
        await oldReplyToMessage(
            msg,
            Environment.getIdText(msg.chat.id, msg.from?.id, msg.reply_to_message?.from?.id),
            "MarkdownV2",
        ).catch(logError);
    }
}
