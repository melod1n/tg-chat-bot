import {Command} from "../base/command.js";
import {logError, oldSendMessage, randomValue} from "../util/utils.js";
import type {Message} from "typescript-telegram-bot-api";
import {Environment} from "../common/environment.js";

export class WhatBetter extends Command {
    override command = ["what", "что"];
    override argsMode = "required" as const;

    override title = Environment.commandTitles.whatBetter;
    override description = Environment.commandDescriptions.whatBetter;

    private argsRe = /^(better|лучше)\s+([\s\S]+?)\s+(or|или)\s+([\s\S]+)$/i;

    override async execute(msg: Message, match?: RegExpExecArray) {
        const args = (match?.[3] ?? "").trim();
        const m = this.argsRe.exec(args);
        if (!m) return;
        const a = m[2]?.trim();
        const b = m[4]?.trim();
        if (!a || !b) return;

        const text = `${randomValue(Environment.ANSWERS.better) ?? Environment.betterFallbackText} ${randomValue([a, b]) ?? a}`;

        await oldSendMessage(msg, text).catch(logError);
    }
}
