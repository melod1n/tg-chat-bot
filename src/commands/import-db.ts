import {Command} from "../base/command.js";
import type {Message} from "typescript-telegram-bot-api";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {bot} from "../index.js";
import {DatabaseManager} from "../db/database-manager.js";
import type {DatabaseBackupPayload} from "../db/database-manager.js";
import {downloadTelegramFile, logError, replyToMessage, sendErrorPlaceholder} from "../util/utils.js";
import {Environment} from "../common/environment.js";
import {MessageStore} from "../common/message-store.js";
import {UserStore} from "../common/user-store.js";

export class ImportDb extends Command {
    override command = ["importdb"];

    override argsMode = "optional" as const;

    override requirements = Requirements.Build(Requirement.BOT_CREATOR);

    override async execute(msg: Message, match?: RegExpExecArray | null): Promise<void> {
        try {
            const payloadText = await this.resolvePayloadText(msg, match);
            if (!payloadText) {
                await replyToMessage({message: msg, text: Environment.databaseImportNeedJsonText});
                return;
            }

            const payload = JSON.parse(payloadText) as DatabaseBackupPayload;
            const result = await DatabaseManager.importBackupFromJsonPayload(payload);

            MessageStore.clear();
            UserStore.clear();

            await replyToMessage({
                message: msg,
                text: `${Environment.databaseImportDoneText} Users: ${result.users}, messages: ${result.messages}.`,
            });
        } catch (error) {
            logError(error instanceof Error ? error : String(error));
            await sendErrorPlaceholder(msg);
        }
    }

    private async resolvePayloadText(msg: Message, match?: RegExpExecArray | null): Promise<string | null> {
        const argText = match?.[3]?.trim();
        if (argText) return argText;

        const document = msg.document ?? msg.reply_to_message?.document;
        if (!document) return null;

        const file = await bot.getFile({file_id: document.file_id});
        const buffer = await downloadTelegramFile(file.file_path);
        return buffer ? buffer.toString("utf8").trim() : null;
    }
}
