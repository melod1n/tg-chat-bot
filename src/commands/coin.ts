import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {getRangedRandomInt, logError, oldReplyToMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";

export class Coin extends Command {
    override title = Environment.commandTitles.coin;
    override description = Environment.commandDescriptions.coin;

    override async execute(msg: Message): Promise<void> {
        const random = getRangedRandomInt(0, 2);
        const headsOrTails = Environment.getCoinResultText(random === 1 ? Environment.coinHeadsText : Environment.coinTailsText) + " 🪙";
        await oldReplyToMessage(msg, headsOrTails, "Markdown").catch(logError);
    }
}
