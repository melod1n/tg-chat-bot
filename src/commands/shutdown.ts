import {Command} from "../base/command";
import type {Message} from "typescript-telegram-bot-api";
import {Requirements} from "../base/requirements";
import {Requirement} from "../base/requirement";
import {shutdown as shutdownApp} from "../index";
import {delay, logError, randomValue, sendMessage} from "../util/utils";
import {Environment} from "../common/environment";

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
