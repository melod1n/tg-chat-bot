import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {logError, randomValue, replyToMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";

export class PrefixResponse extends Command {
    override async execute(msg: Message): Promise<void> {
        await replyToMessage({message: msg, text: randomValue(Environment.ANSWERS.prefix) ?? Environment.prefixFallbackText}).catch(logError);
    }
}
