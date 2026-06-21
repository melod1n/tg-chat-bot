import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {fullName, logError, oldSendMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";
import {botUser} from "../index.js";

export class AdminsRemove extends Command {
    override command = "removeAdmin";
    override title = Environment.commandTitles.adminsRemove;
    override description = Environment.commandDescriptions.adminsRemove;

    override requirements = Requirements.Build(
        Requirement.BOT_CREATOR,
        Requirement.REPLY,
        Requirement.CHAT,
    );

    override async execute(msg: Message): Promise<void> {
        if (!msg.reply_to_message || !msg.reply_to_message.from) return;

        const id = msg.reply_to_message.from.id;
        const text = fullName(msg.reply_to_message.from);

        if (id === botUser.id) {
            await oldSendMessage(msg, Environment.botCannotRemoveItselfFromAdminsText).catch(logError);
            return;
        }

        if (id === Environment.CREATOR_ID) {
            await oldSendMessage(msg, Environment.botCreatorCannotStopBeingAdminText).catch(logError);
            return;
        }

        if (await Environment.removeAdmin(id)) {
            await oldSendMessage(msg, Environment.getUserNoLongerAdminText(text)).catch(logError);
        } else {
            await oldSendMessage(msg, Environment.getUserWasNotAdminText(text)).catch(logError);
        }
    }
}
