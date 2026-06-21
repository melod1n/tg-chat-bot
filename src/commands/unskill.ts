import type {Message} from "typescript-telegram-bot-api";
import {Command} from "../base/command.js";
import {logError, sendMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";
import {skillContext} from "../skills/context.js";
import {skillRegistry} from "../skills/registry.js";

export class Unskill extends Command {
    override argsMode = "optional" as const;

    override title = Environment.commandTitles.unskill;
    override description = Environment.commandDescriptions.unskill;

    override async execute(msg: Message, match?: RegExpExecArray) {
        if (!msg.from?.id) return;

        const skillName = match?.[3]?.trim();

        if (skillName) {
            if (!skillContext.isActive(msg.from.id, skillName)) {
                await sendMessage({
                    message: msg,
                    text: Environment.getUnskillNotActiveText(skillName),
                }).catch(logError);
                return;
            }

            skillContext.deactivate(msg.from.id, skillName);
            await sendMessage({
                message: msg,
                text: Environment.getUnskillOneText(skillName),
            }).catch(logError);
        } else {
            skillContext.deactivate(msg.from.id);
            await sendMessage({
                message: msg,
                text: Environment.getUnskillAllText,
            }).catch(logError);
        }
    }
}
