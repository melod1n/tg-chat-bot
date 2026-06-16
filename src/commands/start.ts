import {Command} from "../base/command";
import type {Message} from "typescript-telegram-bot-api";
import {commands} from "../index";
import {Help} from "./help";
import {Environment} from "../common/environment";

export class Start extends Command {
    override title = Environment.commandTitles.start;
    override description = Environment.commandDescriptions.start;

    override async execute(msg: Message): Promise<void> {
        await commands.find(e => e instanceof Help)?.execute(msg);
    }
}
