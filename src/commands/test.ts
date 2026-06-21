import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {logError, oldReplyToMessage, randomValue} from "../util/utils.js";
import {Environment} from "../common/environment.js";

export class Test extends Command {
    override regexp = /^(test|тест|еуые|ntcn|инноке(нтий|ш|нтич))$/i;
    override title = Environment.commandTitles.test;
    override description = Environment.commandDescriptions.test;

    override async execute(msg: Message) {
        await oldReplyToMessage(msg, randomValue(Environment.ANSWERS.test) || Environment.defaultTestAnswerText).catch(logError);
    }
}
