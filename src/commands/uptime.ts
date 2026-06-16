import {Command} from "../base/command";
import type {Message} from "typescript-telegram-bot-api";
import {getUptime, logError, oldSendMessage} from "../util/utils";
import {Environment} from "../common/environment";

export class Uptime extends Command {
    override title = Environment.commandTitles.uptime;
    override description = Environment.commandDescriptions.uptime;

    override async execute(msg: Message): Promise<void> {
        await oldSendMessage(msg, getUptime()).catch(logError);
    }
}
