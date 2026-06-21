import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {shutdown as shutdownApp} from "../index.js";
import {delay, logError, randomValue, sendMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";

const timings = [1500, 2500];
const timer = [3, 2, 1];

export class Shutdown extends Command {
    override title = Environment.commandTitles.shutdown;
    override description = Environment.commandDescriptions.shutdown;

    override argsMode = "optional" as const;

    override requirements = Requirements.Build(Requirement.BOT_CREATOR);

    override async execute(msg: Message, match?: RegExpExecArray): Promise<void> {
        const send = async (text: string) => {
            await sendMessage({chat_id: msg.chat.id, text}).catch(logError);
        };

        await send(Environment.shutdownFallbackText);

        const now = match?.[3]?.toLowerCase() === "now";
        if (msg.chat.type !== "private" && !now) {
            for (const text of Environment.shutdownSequenceTexts) {
                await delay(randomValue(timings) ?? 1500);
                await send(text);
            }

            await delay(randomValue(timings) ?? 1500);

            for (const t of timer) {
                await send(`${t}`);
                await delay(1000);
            }
        }

        await send(Environment.shutdownDoneText);

        await delay(2000);
        await shutdownApp("manual");
    }
}
