import {Command} from "../base/command.js";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {fullName, logError, oldSendMessage} from "../util/utils.js";
import type {Message} from "typescript-telegram-bot-api";
import {botUser} from "../index.js";
import {Environment} from "../common/environment.js";

export class Unignore extends Command {
    override title = Environment.commandTitles.unignore;
    override description = Environment.commandDescriptions.unignore;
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
            await oldSendMessage(msg, Environment.botAlreadyAlwaysListensToItselfText).catch(logError);
            return;
        }

        if (id === Environment.CREATOR_ID) {
            await oldSendMessage(msg, Environment.botAlwaysListensToCreatorText).catch(logError);
            return;
        }

        if (await Environment.removeMute(id)) {
            await oldSendMessage(msg, Environment.getUserUnignoredText(text)).catch(logError);
        } else {
            await oldSendMessage(msg, Environment.getUserWasNotIgnoredText(text)).catch(logError);
        }
    }
}
