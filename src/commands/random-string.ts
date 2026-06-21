import {Command} from "../base/command.js";
import {getRandomInt, logError, replyToMessage} from "../util/utils.js";
import type {Message} from "typescript-telegram-bot-api";
import {Environment} from "../common/environment.js";

export class RandomString extends Command {
    override argsMode = "optional" as const;

    override title = Environment.commandTitles.randomString;
    override description = Environment.commandDescriptions.randomString;

    override async execute(msg: Message) {
        if (!msg.text) return;

        const [, lengthArg] = msg.text.trim().split(/\s+/);
        const requestedLength = Number(lengthArg ?? 1);

        const length = Number.isSafeInteger(requestedLength)
            ? Math.min(4096, Math.max(1, requestedLength))
            : 1;

        const characters = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя0123456789");
        let result = "";

        for (let i = 0; i < length; i++) {
            result += characters[getRandomInt(characters.length)];
        }

        await replyToMessage({
            message: msg,
            text: Environment.getExpandableBlockquoteText(result),
            parse_mode: "HTML"
        }).catch(logError);
    }
}
