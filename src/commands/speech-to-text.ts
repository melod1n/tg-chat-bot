import type {Message} from "typescript-telegram-bot-api";
import {Command} from "../base/command.js";
import {isTranscribableAudioDownload, resolveSpeechToTextProviderForUser, transcribeSpeechDownloadsWithConfig} from "../ai/speech-to-text.js";
import {attachmentsToDownloadedFiles, cacheMessageAttachments} from "../ai/telegram-attachments.js";
import {MessageStore} from "../common/message-store.js";
import type {StoredAttachment} from "../model/stored-attachment.js";
import {logError, replyToMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";
import {parseProviderToken} from "../ai/provider-aliases.js";
import {botUser} from "../index.js";
import {getTelegramTextLimit} from "../common/telegram-message-limits.js";
import {resolveAiProviderInstanceRuntimeConfigForProvider} from "../common/user-ai-settings.js";

async function collectStoredAttachments(msg: Message | undefined): Promise<StoredAttachment[]> {
    if (!msg) return [];

    const stored = await MessageStore.get(msg.chat.id, msg.message_id);
    if (stored?.attachments?.length) return stored.attachments;

    return cacheMessageAttachments(msg);
}

async function collectAudioDownloads(msg: Message) {
    const attachments = [
        ...await collectStoredAttachments(msg),
        ...await collectStoredAttachments(msg.reply_to_message),
    ];
    const seen = new Set<string>();

    return attachmentsToDownloadedFiles(attachments)
        .filter(isTranscribableAudioDownload)
        .filter(download => {
            const key = `${download.fileId}:${download.path}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
}

export class SpeechToText extends Command {
    override command = ["stt", "transcribe"];
    override argsMode = "optional" as const;

    override title = Environment.commandTitles.speechToText;
    override description = Environment.commandDescriptions.speechToText;

    override async execute(msg: Message, match?: RegExpExecArray | null): Promise<void> {
        if (!msg.from) return;

        const args = match?.[3]?.trim() ?? "";
        const explicitProvider = parseProviderToken(args.split(/\s+/)[0]);
        const downloads = await collectAudioDownloads(msg);

        if (!downloads.length) {
            await replyToMessage({
                message: msg,
                text: Environment.speechToTextInstructionText,
            }).catch(logError);
            return;
        }

        try {
            const resolved = await resolveSpeechToTextProviderForUser(msg.from.id, explicitProvider, {
                allowFallback: !explicitProvider,
            });
            const runtimeConfig = !explicitProvider || explicitProvider === resolved.provider
                ? await resolveAiProviderInstanceRuntimeConfigForProvider(msg.from.id, resolved.provider)
                : undefined;
            const transcript = await transcribeSpeechDownloadsWithConfig(resolved.provider, downloads, runtimeConfig);
            const text = transcript.trim() || Environment.speechToTextEmptyResultText;
            const limit = getTelegramTextLimit(botUser?.is_premium ?? false);

            await replyToMessage({
                message: msg,
                text: text.length > limit ? text.slice(0, limit - 3) + "..." : text,
            }).catch(logError);
        } catch (e) {
            logError(e instanceof Error ? e : String(e));
            await replyToMessage({
                message: msg,
                text: e instanceof Error ? e.message : String(e),
            }).catch(logError);
        }
    }
}
