import type {Message} from "typescript-telegram-bot-api";
import {chatCommandToString, delay, logError, sendMessage} from "../util/utils.js";
import {Command} from "../base/command.js";
import {commands} from "../index.js";
import {TelegramError} from "typescript-telegram-bot-api/dist/errors.js";
import {Environment} from "../common/environment.js";

export class Help extends Command {
    override command = ["h", "help"];

    override title = Environment.commandTitles.help;
    override description = Environment.commandDescriptions.help;

    override async execute(msg: Message) {
        if (!msg.from) return;
        let text = Environment.commandsHeaderText;

        commands.forEach(c => {
            text += `${chatCommandToString(c)}\n`;
        });

        await sendMessage({chat_id: msg.from.id, text: text})
            .then(async () => {
                if (msg.chat.type !== "private") {
                    await sendMessage({message: msg, text: Environment.sentCommandsInDmText}).catch(logError);
                }
            })
            .catch(async (e) => {
                if (e instanceof TelegramError) {
                    if (e.response?.error_code === 403) {
                        await sendMessage({
                            message: msg,
                            text: Environment.couldNotSendCommandsInDmText
                        }).catch(logError);

                        await delay(1000);
                        await sendMessage({message: msg, text: text}).catch(logError);
                    }
                }
            });
    }
}
