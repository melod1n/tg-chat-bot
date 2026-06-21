import {Command} from "../base/command.js";
import {FileOptions} from "typescript-telegram-bot-api";
import type {Message} from "typescript-telegram-bot-api";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {Environment} from "../common/environment.js";
import fs from "node:fs";
import {logError, replyToMessage, sendErrorPlaceholder} from "../util/utils.js";
import {bot} from "../index.js";
import {enqueueTelegramApiCall} from "../util/telegram-api-queue.js";
import {DatabaseManager} from "../db/database-manager.js";
import type {DatabaseBackupArtifact} from "../db/database-manager.js";

export class ExportDb extends Command {

    override command = ["exportdb"];

    override argsMode = "none" as const;

    override requirements = Requirements.Build(Requirement.BOT_CREATOR);

    override async execute(msg: Message): Promise<void> {
        let backups: DatabaseBackupArtifact[] = [];
        try {
            backups = await DatabaseManager.exportBackupArtifacts();
            if (!backups.length) {
                throw new Error("Database backup artifacts were not created.");
            }

            for (const backup of backups) {
                await enqueueTelegramApiCall(
                    () => bot.sendDocument({
                        chat_id: Environment.CREATOR_ID,
                        document: new FileOptions(
                            fs.createReadStream(backup.filePath),
                            {filename: backup.fileName, contentType: backup.contentType},
                        ),
                        caption: Environment.databaseBackupCaption,
                    }),
                    {method: "sendDocument", chatId: Environment.CREATOR_ID, chatType: "private"}
                );
            }

            if (msg.chat.id !== Environment.CREATOR_ID) {
                await replyToMessage({message: msg, text: Environment.databaseBackupSentText});
            }
        } catch (e) {
            logError(e instanceof Error ? e : String(e));
            await sendErrorPlaceholder(msg);
        } finally {
            for (const backup of backups) {
                await backup.cleanup();
            }
        }
    }
}
