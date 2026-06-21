import fs from "node:fs";
import type {StoredMessage} from "../model/stored-message.js";
import type {Message} from "typescript-telegram-bot-api";
import {extractTextMessage, getPhotoMaxSize, isStoredMessage} from "../util/utils.js";
import {KeyedAsyncLock} from "../util/async-lock.js";
import {setLruMapValue} from "../util/lru-map.js";
import {createStoredImageAttachment} from "./stored-attachment-utils.js";
import type {StoredAttachment} from "../model/stored-attachment.js";
import {MessageDao} from "../db/message-dao.js";

const MESSAGE_CACHE_MAX_ENTRIES = 10_000;

export const messageDao = new MessageDao();

function hasExistingGeneratedImageAttachment(attachments: StoredAttachment[] | null | undefined): boolean {
    return attachments?.some(attachment => attachment.kind === "image"
        && attachment.scope === "bot_output"
        && attachment.artifactKind === "generated_file"
        && !!attachment.cachePath
        && fs.existsSync(attachment.cachePath)) ?? false;
}

export class MessageStore {
    private static map = new Map<string, StoredMessage>();
    private static locks = new KeyedAsyncLock();

    private static key(chatId: number, messageId: number) {
        return `${chatId}:${messageId}`;
    }

    static all(): Map<string, StoredMessage> {
        return this.map;
    }

    static async put(m: Message | StoredMessage): Promise<StoredMessage> {
        const isStored = isStoredMessage(m);
        const rawMessage = isStored ? undefined : m;
        const maxSize = rawMessage ? getPhotoMaxSize(rawMessage.photo) : null;
        const shouldSynthesizePhotoAttachment = !!maxSize && !rawMessage?.from?.is_bot;

        const msg: StoredMessage = isStored ? m : {
            chatId: m.chat.id,
            id: m.message_id,
            replyToMessageId: m.reply_to_message?.message_id,
            fromId: <number>m.from?.id,
            text: extractTextMessage(m),
            quoteText: m.quote?.text,
            date: m.date ?? 0,
            deletedByBotAt: undefined,
            attachments: shouldSynthesizePhotoAttachment ? [createStoredImageAttachment({
                fileId: maxSize.file_id,
                fileUniqueId: maxSize.file_unique_id,
                fileName: `${maxSize.file_unique_id || maxSize.file_id}.jpg`,
            })] : undefined,
            pipelineAudit: undefined,
        };

        const key = this.key(msg.chatId, msg.id);
        return this.locks.runExclusive(key, async () => {
            const existing = this.map.get(key) ?? await messageDao.getById({chatId: msg.chatId, id: msg.id});
            const keepExistingAttachments = !isStored
                && shouldSynthesizePhotoAttachment
                && hasExistingGeneratedImageAttachment(existing?.attachments);
            const merged: StoredMessage = {
                chatId: msg.chatId,
                id: msg.id,
                replyToMessageId: msg.replyToMessageId ?? existing?.replyToMessageId,
                fromId: msg.fromId,
                text: msg.text !== undefined ? msg.text : existing?.text,
                quoteText: msg.quoteText ? msg.quoteText : existing?.quoteText,
                date: msg.date,
                deletedByBotAt: msg.deletedByBotAt !== undefined ? msg.deletedByBotAt : existing?.deletedByBotAt,
                attachments: keepExistingAttachments ? existing?.attachments : msg.attachments !== undefined ? msg.attachments : existing?.attachments,
                pipelineAudit: msg.pipelineAudit !== undefined ? msg.pipelineAudit : existing?.pipelineAudit,
            };

            setLruMapValue(this.map, key, merged, MESSAGE_CACHE_MAX_ENTRIES);
            await messageDao.insert(messageDao.mapStoredTo([merged]));
            return merged;
        });
    }

    static async get(chatId: number, messageId: number | undefined): Promise<StoredMessage | null> {
        if (!messageId) return null;

        const key = this.key(chatId, messageId);
        return this.locks.runExclusive(key, async () => {
            const message = await messageDao.getById({chatId: chatId, id: messageId});
            if (!message) return null;

            setLruMapValue(this.map, this.key(message.chatId, messageId), message, MESSAGE_CACHE_MAX_ENTRIES);
            return message;
        });
    }

    static async delete(chatId: number, messageId: number): Promise<void> {
        const key = this.key(chatId, messageId);
        await this.locks.runExclusive(key, async () => {
            // Same-key locking serializes put/get/delete, so a deleted row cannot be
            // repopulated into the cache or resurrected by a concurrent write.
            this.map.delete(key);
            await messageDao.deleteById({chatId, id: messageId});
        });
    }

    static clear() {
        this.map.clear();
    }
}
