import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {logError, replyToMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";

export class Debug extends Command {
    override title = Environment.commandTitles.debug;
    override description = Environment.commandDescriptions.debug;

    override requirements = Requirements.Build(Requirement.BOT_ADMIN);

    override async execute(msg: Message): Promise<void> {
        const msgToDebug = msg.reply_to_message ? msg.reply_to_message : msg;

        const json = JSON.stringify(msgToDebug, null, 2);
        const text = `\`\`\`json\n${json}\n\`\`\``;
        await replyToMessage({message: msg, text: text, parse_mode: "Markdown"}).catch(logError);
    }
}
