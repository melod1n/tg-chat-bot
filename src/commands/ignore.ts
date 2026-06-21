import {Command} from "../base/command.js";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import type {Message} from "typescript-telegram-bot-api";
import {fullName, logError, oldSendMessage} from "../util/utils.js";
import {botUser} from "../index.js";
import {Environment} from "../common/environment.js";

export class Ignore extends Command {
    override title = Environment.commandTitles.ignore;
    override description = Environment.commandDescriptions.ignore;

    override requirements = Requirements.Build(
        Requirement.BOT_ADMIN,
        Requirement.CHAT,
        Requirement.CHAT_ADMIN,
        Requirement.BOT_CHAT_ADMIN,
        Requirement.REPLY,
    );

    override async execute(msg: Message) {
        if (!msg.reply_to_message || !msg.reply_to_message.from) return;

        const id = msg.reply_to_message.from.id;
        const text = fullName(msg.reply_to_message.from);

        if (id === botUser.id) {
            await oldSendMessage(msg, Environment.botWillNotIgnoreItselfText).catch(logError);
            return;
        }

        if (id === Environment.CREATOR_ID) {
            await oldSendMessage(msg, Environment.botWillNotIgnoreCreatorText).catch(logError);
            return;
        }

        if (await Environment.addMute(id)) {
            await oldSendMessage(msg, Environment.getUserIgnoredText(text)).catch(logError);
        } else {
            await oldSendMessage(msg, Environment.getUserAlreadyIgnoredText(text)).catch(logError);
        }
    }
}
