import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {errorPlaceholder, logError, oldSendMessage} from "../util/utils.js";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {Environment} from "../common/environment.js";

export class Ae extends Command {
    override argsMode = "required" as const;

    override command = ["ae"];

    override title = Environment.commandTitles.ae;
    override description = Environment.commandDescriptions.ae;

    override requirements = Requirements.Build(Requirement.BOT_CREATOR);

    override async execute(msg: Message, params?: RegExpExecArray) {
        const match = params?.[3] || "";

        try {
            let result = this.executeEvaluation(match);
            await oldSendMessage(msg, result).catch(async () => await errorPlaceholder(msg));
        } catch (error) {
            const normalizedError = error instanceof Error ? error : new Error(String(error));
            const text = normalizedError.message.toString();

            if (text.includes("is not defined")) {
                await oldSendMessage(msg, Environment.variableNotDefinedText).catch(logError);
                return;
            }

            logError(`${text}
                * Stacktrace: ${normalizedError.stack}`);

            await oldSendMessage(msg, text).catch(logError);
        }
    }

    executeEvaluation(evaluation: string): string {
        try {
            let e = eval(evaluation);

            e = ((typeof e == "string") ? e : JSON.stringify(e));

            return e;
        } catch (error) {
            const normalizedError = error instanceof Error ? error : new Error(String(error));
            const text = normalizedError.message.toString();

            if (text.includes("is not defined")) {
                return Environment.evaluationVariableNotDefinedText;
            }

            logError(`${text}
                * Stacktrace: ${normalizedError.stack}`);

            return text;
        }
    }
}
