import {Command} from "../base/command";
import type {Message} from "typescript-telegram-bot-api";
import {logError, oldReplyToMessage, randomValue} from "../util/utils";
import {Environment} from "../common/environment";

export class Test extends Command {
    override regexp = /^(test|тест|еуые|ntcn|инноке(нтий|ш|нтич))$/i;
    override title = Environment.commandTitles.test;
    override description = Environment.commandDescriptions.test;

    override async execute(msg: Message) {
        await oldReplyToMessage(msg, randomValue(Environment.ANSWERS.test) || Environment.defaultTestAnswerText).catch(logError);
    }
}
