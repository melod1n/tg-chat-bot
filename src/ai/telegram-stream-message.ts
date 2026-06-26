import {FileOptions} from "typescript-telegram-bot-api";
import type {InlineKeyboardMarkup, Message} from "typescript-telegram-bot-api";
import {bot} from "../index.js";
import {buildCancelledGenerationText, isMarkupFailed, logError, replyToMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";
import {MessageStore} from "../common/message-store.js";
import {createQueuedFunction} from "../util/async-lock.js";
import {enqueueTelegramApiCall, type TelegramApiQueueTaskOptions} from "../util/telegram-api-queue.js";
import {appLogger} from "../logging/logger.js";
import fs from "node:fs";
import path from "node:path";
import type {StoredAttachment, StoredAttachmentKind} from "../model/stored-attachment.js";
import type {StoredMessage} from "../model/stored-message.js";
import type {AiProvider} from "../model/ai-provider.js";
import {AI_IMAGE_OUTPUT_MODE_DOCUMENT} from "../common/user-ai-settings.js";
import type {UserAiImageOutputMode} from "../common/user-ai-settings.js";
import {recordToolCall} from "../common/ai-observability.js";
import {shouldRenderStreamStatus} from "./stream-status-throttle.js";
import {PIPELINE_ATTACHMENT_LIMIT_BYTES} from "./user-request-pipeline/types.js";
import {escapeMarkdownV2Text, formatTelegramMarkdownV2, renderPlainTextMarkdownLite, TELEGRAM_MARKDOWN_V2_PARSE_MODE} from "../util/markdown-v2-renderer.js";
import {TELEGRAM_CAPTION_LIMIT, TELEGRAM_RICH_TEXT_LIMIT, getTelegramTextLimit, truncateTelegramText} from "../common/telegram-message-limits.js";
import type {BoundaryValue} from "../common/boundary-types.js";
import {PSEUDO_TOOL_CALL_FALLBACK_TEXT, detectPseudoToolCallStart} from "./pseudo-tool-call-guard.js";

const TELEGRAM_PHOTO_LIMIT_BYTES = 10 * 1024 * 1024;
const EDIT_INTERVAL_MS = 4500;
const logger = appLogger.child("telegram-stream-message");

export type TelegramArtifactFile = {
    kind: "image" | "file";
    path: string;
    fileName: string;
    mimeType?: string;
    sizeBytes: number;
};

export type TelegramToolExecutionRecord = {
    toolName: string;
    callId: string;
    argumentsText: string;
    resultChars: number;
    startedAt: string;
    finishedAt: string;
};

export type TelegramOutputAttachmentRecord = {
    artifactKind: "generated_file" | "tts_audio";
    fileName: string;
    mimeType?: string;
    sizeBytes?: number;
    messageId?: number;
};

export class TelegramStreamMessage {
    private waitMessage: Message | null = null;
    private timer: NodeJS.Timeout | null = null;
    private lastSent = "";
    private text = "";
    private status = "";
    private renderedStatus = "";
    private lastRenderedStatusAt = 0;
    private mediaMode = false;
    private cancelled = false;
    private cancelledProvider = "";
    private readonly sendImagesAsDocuments: boolean;
    private readonly telegramTextLimit: number;
    private abortSignal?: AbortSignal;
    private readonly startedAt = Date.now();
    private readonly enqueueEdit = createQueuedFunction();
    private readonly toolExecutions: TelegramToolExecutionRecord[] = [];
    private readonly outputAttachments: TelegramOutputAttachmentRecord[] = [];
    private pseudoToolCallSuppressed = false;

    constructor(
        private readonly sourceMessage: Message,
        private readonly cancelRequestId: string,
        private readonly stream: boolean,
        private readonly regenerateCallbackData?: string,
        private readonly targetMessage?: Message,
        private readonly cancelProvider?: AiProvider,
        private readonly isGuest?: boolean,
        imageOutputMode: UserAiImageOutputMode = "photo",
        isPremiumBot = false,
        abortSignal?: AbortSignal,
    ) {
        this.sendImagesAsDocuments = imageOutputMode === AI_IMAGE_OUTPUT_MODE_DOCUMENT;
        this.telegramTextLimit = getTelegramTextLimit(isPremiumBot);
        this.abortSignal = abortSignal;
    }

    private enqueueTelegramApiCall<T extends BoundaryValue>(task: () => Promise<T>, options: TelegramApiQueueTaskOptions): Promise<T> {
        return enqueueTelegramApiCall(task, this.abortSignal ? {...options, signal: this.abortSignal} : options);
    }

    keyboard(): InlineKeyboardMarkup {
        return {
            inline_keyboard: [[{
                text: Environment.cancelText,
                callback_data: `/cancel_ai ${this.cancelRequestId}`,
            }]],
        };
    }

    emptyKeyboard(): InlineKeyboardMarkup {
        return {inline_keyboard: []};
    }

    regenerateKeyboard(): InlineKeyboardMarkup | null {
        if (!this.regenerateCallbackData) return null;

        return {
            inline_keyboard: [[{
                text: Environment.regenerateText,
                callback_data: this.regenerateCallbackData,
            }]],
        };
    }

    private isMessageNotModified(message: string): boolean {
        return message.includes("message is not modified");
    }

    private plainTextFallback(input: string): string {
        return renderPlainTextMarkdownLite(input, Environment.waitThinkText);
    }

    private async updateKeyboard(replyMarkup: InlineKeyboardMarkup): Promise<void> {
        if (!this.waitMessage) return;

        try {
            await this.enqueueTelegramApiCall(
                () => bot.editMessageReplyMarkup({
                    chat_id: this.waitMessage!.chat.id,
                    message_id: this.waitMessage!.message_id,
                    reply_markup: replyMarkup,
                }),
                {
                    method: "editMessageReplyMarkup",
                    chatId: this.waitMessage.chat.id,
                    chatType: this.waitMessage.chat.type,
                }
            );
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            if (!this.isMessageNotModified(message)) logError(e instanceof Error ? e : message);
        }
    }

    private async removeKeyboard(): Promise<void> {
        await this.updateKeyboard(this.emptyKeyboard());
    }

    private startFlushTimer(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = setInterval(() => this.flush().catch(logError), EDIT_INTERVAL_MS);
    }

    private visibleText(limit = this.telegramTextLimit): string {
        this.suppressPseudoToolCallIfNeeded();
        const parts = [this.text, this.renderedStatus].filter(v => v && v.trim().length);
        let value = parts.join("\n\n").trim() || Environment.waitThinkText;
        return truncateTelegramText(value, limit);
    }

    private visibleCaption(): string {
        return truncateTelegramText(this.visibleText(), TELEGRAM_CAPTION_LIMIT);
    }

    private richText(): string {
        return this.visibleText(TELEGRAM_RICH_TEXT_LIMIT);
    }

    responseMessageId(): number | undefined {
        return this.waitMessage?.message_id;
    }

    async start(initialStatus: string): Promise<Message> {
        this.status = initialStatus;
        this.renderedStatus = initialStatus;
        this.lastRenderedStatusAt = Date.now();
        const rawText = this.visibleText();
        const formatted = formatTelegramMarkdownV2(rawText, Environment.waitThinkText);

        if (this.targetMessage) {
            this.waitMessage = this.targetMessage;

            try {
                await MessageStore.put(this.targetMessage).catch(logError);
                const result = await this.enqueueTelegramApiCall(
                    () => bot.editMessageText({
                        chat_id: this.targetMessage!.chat.id,
                        message_id: this.targetMessage!.message_id,
                        text: formatted,
                        parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                        reply_markup: this.keyboard(),
                    }),
                    {
                        method: "editMessageText",
                        chatId: this.targetMessage.chat.id,
                        chatType: this.targetMessage.chat.type,
                    }
                );
                if (result && result !== true) this.waitMessage = result;
                this.mediaMode = false;
                this.lastSent = rawText;
                await this.store();
                this.startFlushTimer();
                return this.waitMessage;
            } catch (e) {
                const message = e instanceof Error ? e.message : String(e);
                if (this.isMessageNotModified(message)) {
                    this.lastSent = rawText;
                    await this.updateKeyboard(this.keyboard());
                    await this.store();
                    this.startFlushTimer();
                    return this.waitMessage;
                }

                if (isMarkupFailed(e as Error)) {
                    try {
                        const result = await this.enqueueTelegramApiCall(
                            () => bot.editMessageText({
                                chat_id: this.targetMessage!.chat.id,
                                message_id: this.targetMessage!.message_id,
                                text: this.plainTextFallback(rawText),
                                reply_markup: this.keyboard(),
                            }),
                            {
                                method: "editMessageText",
                                chatId: this.targetMessage.chat.id,
                                chatType: this.targetMessage.chat.type,
                            }
                        );
                        if (result && result !== true) this.waitMessage = result;
                        this.mediaMode = false;
                        this.lastSent = rawText;
                        await this.store();
                        this.startFlushTimer();
                        return this.waitMessage;
                    } catch (fallbackError) {
                        logError(fallbackError instanceof Error ? fallbackError : String(fallbackError));
                    }
                }

                logError(e instanceof Error ? e : message);
                this.waitMessage = null;
                this.mediaMode = false;
            }
        }

        try {
            this.waitMessage = await replyToMessage({
                message: this.sourceMessage,
                text: formatted,
                parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                reply_markup: this.keyboard(),
            });
        } catch (e) {
            if (!isMarkupFailed(e as Error)) throw e;

            this.waitMessage = await replyToMessage({
                message: this.sourceMessage,
                text: this.plainTextFallback(rawText),
                reply_markup: this.keyboard(),
            });
        }
        this.lastSent = rawText;
        this.startFlushTimer();
        return this.waitMessage;
    }

    setStatus(status: string): void {
        if (this.cancelled) return;
        this.status = status;
    }

    getStatus(): string {
        return this.status;
    }

    clearStatus(): void {
        if (this.cancelled) return;
        this.status = "";
    }

    private syncRenderedStatus(force = false): void {
        if (!shouldRenderStreamStatus({
            current: this.status,
            rendered: this.renderedStatus,
            lastRenderedAt: this.lastRenderedStatusAt,
            force,
        })) {
            return;
        }

        this.renderedStatus = this.status;
        this.lastRenderedStatusAt = Date.now();
    }

    append(delta: string): void {
        if (this.cancelled) return;
        if (this.pseudoToolCallSuppressed) return;
        if (!delta) return;
        this.text += delta;
        this.suppressPseudoToolCallIfNeeded();
    }

    replaceText(text: string): void {
        if (this.cancelled) return;
        this.pseudoToolCallSuppressed = false;
        this.text = text;
        this.suppressPseudoToolCallIfNeeded();
    }

    private suppressPseudoToolCallIfNeeded(): string | null {
        const toolName = detectPseudoToolCallStart(this.text);
        if (!toolName) return null;

        this.text = PSEUDO_TOOL_CALL_FALLBACK_TEXT;
        this.pseudoToolCallSuppressed = true;
        logger.warn("pseudo_tool_call_suppressed", {
            requestId: this.cancelRequestId,
            toolName,
        });

        return toolName;
    }

    getText(): string {
        return this.text;
    }

    recordToolExecution(record: TelegramToolExecutionRecord): void {
        this.toolExecutions.push(record);
        recordToolCall();
        logger.debug("tool.execution.recorded", {
            requestId: this.cancelRequestId,
            toolName: record.toolName,
            callId: record.callId,
            resultChars: record.resultChars,
        });
    }

    getToolExecutions(): TelegramToolExecutionRecord[] {
        return [...this.toolExecutions];
    }

    recordOutputAttachment(record: TelegramOutputAttachmentRecord): void {
        this.outputAttachments.push(record);
        logger.debug("output_attachment.recorded", {
            requestId: this.cancelRequestId,
            artifactKind: record.artifactKind,
            fileName: record.fileName,
            sizeBytes: record.sizeBytes,
            messageId: record.messageId,
        });
    }

    getOutputAttachments(): TelegramOutputAttachmentRecord[] {
        return [...this.outputAttachments];
    }

    sourceChatId(): number {
        return this.sourceMessage.chat.id;
    }

    sourceMessageId(): number {
        return this.sourceMessage.message_id;
    }

    async flush(replyMarkup: InlineKeyboardMarkup | null = this.keyboard(), end?: boolean): Promise<void> {
        return this.enqueueEdit(() => this.flushUnsafe(replyMarkup, end));
    }

    private async flushUnsafe(replyMarkup: InlineKeyboardMarkup | null = this.keyboard(), end?: boolean): Promise<void> {
        if (!this.stream && !end) return;
        if (!this.waitMessage && this.stream) return;

        this.syncRenderedStatus(!!end);

        const normalText = this.mediaMode ? this.visibleCaption() : this.visibleText();
        const useRichText = end && !this.cancelled;
        const next = useRichText ? this.richText() : normalText;
        const shouldRemoveKeyboard = replyMarkup === null;
        if (next === this.lastSent && shouldRemoveKeyboard) {
            await this.removeKeyboard();
            return;
        }

        const formatted = formatTelegramMarkdownV2(normalText, Environment.waitThinkText);

        if (next === this.lastSent && replyMarkup !== null) {
            if (end) await this.updateKeyboard(replyMarkup);
            return;
        }

        try {
            if (useRichText) {
                try {
                    if (!this.stream && !this.waitMessage) {
                        if (!this.isGuest) {
                            this.waitMessage = await enqueueTelegramApiCall(
                                () => bot.sendRichMessage({
                                    chat_id: this.sourceMessage.chat.id,
                                    reply_parameters: {message_id: this.sourceMessage.message_id},
                                    rich_message: {markdown: next},
                                }),
                                {
                                    method: "sendRichMessage",
                                    chatId: this.sourceMessage.chat.id,
                                    chatType: this.sourceMessage.chat.type,
                                }
                            );
                        }
                    } else if (this.waitMessage) {
                        const result = await enqueueTelegramApiCall(
                            () => bot.editMessageText({
                                chat_id: this.waitMessage!.chat.id,
                                message_id: this.waitMessage!.message_id,
                                rich_message: {markdown: next},
                                reply_markup: replyMarkup ?? this.emptyKeyboard(),
                            }),
                            {
                                method: "editMessageText",
                                chatId: this.waitMessage.chat.id,
                                chatType: this.waitMessage.chat.type,
                            }
                        );
                        if (result && result !== true) this.waitMessage = result;
                    }

                    if ((!this.stream && !this.isGuest) || this.waitMessage) {
                        if (shouldRemoveKeyboard) await this.removeKeyboard();
                        this.lastSent = next;
                        await this.store();
                        return;
                    }
                } catch (richError) {
                    logger.warn("rich_text_fallback", {
                        requestId: this.cancelRequestId,
                        error: richError instanceof Error ? richError.message : String(richError),
                    });
                }
            }

            if (!this.stream && end && !this.waitMessage) {
                if (this.isGuest) {
                    // await enqueueTelegramApiCall(() => bot.answerGuestQuery({
                    //         guest_query_id: this.sourceMessage.guest_query_id ?? "",
                    //         result: {}
                    //     }),
                    //     {});
                } else {
                    await replyToMessage({
                        message: this.sourceMessage,
                        text: formatted,
                        parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                    });
                }
            } else {
                if (this.waitMessage) {
                    const result = this.mediaMode
                        ? await this.enqueueTelegramApiCall(
                            () => bot.editMessageCaption({
                                chat_id: this.waitMessage!.chat.id,
                                message_id: this.waitMessage!.message_id,
                                caption: formatted,
                                parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                                reply_markup: replyMarkup ?? undefined,
                            }),
                            {
                                method: "editMessageCaption",
                                chatId: this.waitMessage.chat.id,
                                chatType: this.waitMessage.chat.type,
                            }
                        )
                        : await this.enqueueTelegramApiCall(
                            () => bot.editMessageText({
                                chat_id: this.waitMessage!.chat.id,
                                message_id: this.waitMessage!.message_id,
                                text: formatted,
                                parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                                reply_markup: replyMarkup ?? this.emptyKeyboard(),
                            }),
                            {
                                method: "editMessageText",
                                chatId: this.waitMessage.chat.id,
                                chatType: this.waitMessage.chat.type,
                            }
                        );
                    if (result && result !== true) this.waitMessage = result;
                }
            }
            if (shouldRemoveKeyboard) await this.removeKeyboard();
            this.lastSent = next;
            await this.store();
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            if (shouldRemoveKeyboard && this.isMessageNotModified(message)) {
                await this.removeKeyboard();
                this.lastSent = next;
                return;
            }
            if (isMarkupFailed(e as Error)) {
                try {
                    if (!this.stream && end && !this.waitMessage) {
                        if (!this.isGuest) {
                            await replyToMessage({
                                message: this.sourceMessage,
                                text: this.plainTextFallback(normalText),
                            });
                        }
                    } else if (this.waitMessage) {
                        const result = this.mediaMode
                            ? await this.enqueueTelegramApiCall(
                                () => bot.editMessageCaption({
                                    chat_id: this.waitMessage!.chat.id,
                                    message_id: this.waitMessage!.message_id,
                                    caption: this.plainTextFallback(normalText),
                                    reply_markup: replyMarkup ?? undefined,
                                }),
                                {
                                    method: "editMessageCaption",
                                    chatId: this.waitMessage.chat.id,
                                    chatType: this.waitMessage.chat.type,
                                }
                            )
                            : await this.enqueueTelegramApiCall(
                                () => bot.editMessageText({
                                    chat_id: this.waitMessage!.chat.id,
                                    message_id: this.waitMessage!.message_id,
                                    text: this.plainTextFallback(normalText),
                                    reply_markup: replyMarkup ?? this.emptyKeyboard(),
                                }),
                                {
                                    method: "editMessageText",
                                    chatId: this.waitMessage.chat.id,
                                    chatType: this.waitMessage.chat.type,
                                }
                            );
                        if (result && result !== true) this.waitMessage = result;
                    }
                    if (shouldRemoveKeyboard) await this.removeKeyboard();
                    this.lastSent = normalText;
                    await this.store();
                    return;
                } catch (fallbackError) {
                    logError(fallbackError instanceof Error ? fallbackError : String(fallbackError));
                }
            }
            if (!this.isMessageNotModified(message)) logError(e instanceof Error ? e : message);
        }
    }

    async cancel(provider: string): Promise<void> {
        if (this.cancelled) return;  // Already cancelled, prevent double-call
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this.cancelled = true;
        this.cancelledProvider = provider;
        this.status = "";
        this.text = buildCancelledGenerationText(this.text, this.cancelledProvider, this.mediaMode ? TELEGRAM_CAPTION_LIMIT : this.telegramTextLimit);

        // Bypass abort signal so the cancel flush isn't rejected
        const savedSignal = this.abortSignal;
        this.abortSignal = undefined;
        try {
            await this.flush(this.regenerateKeyboard(), true);
        } finally {
            this.abortSignal = savedSignal;
        }
        await this.store();
    }

    async showImage(image: Buffer, attachment?: StoredAttachment): Promise<void> {
        return this.enqueueEdit(() => this.showImageUnsafe(image, attachment));
    }

    async sendArtifact(file: TelegramArtifactFile): Promise<Message | null> {
        return this.enqueueEdit(() => this.sendArtifactUnsafe(file));
    }

    private async showImageUnsafe(image: Buffer, attachment?: StoredAttachment): Promise<void> {
        if (this.cancelled) return;
        const next = this.visibleCaption();
        const useDocument = this.sendImagesAsDocuments;

        if (!this.waitMessage) {
            this.waitMessage = await this.sendFreshImageMessage(image, attachment, next);
            this.mediaMode = true;
            this.lastSent = next;
            await this.storeMediaMessage(this.waitMessage, attachment);
            return;
        }

        const upload = useDocument ? this.createImageUpload(image, attachment) : null;
        try {
            const result = await this.enqueueTelegramApiCall(
                () => bot.editMessageMedia({
                    chat_id: this.waitMessage!.chat.id,
                    message_id: this.waitMessage!.message_id,
                    media: useDocument
                        ? {
                            type: "document",
                            media: upload!,
                            caption: formatTelegramMarkdownV2(next, Environment.waitThinkText),
                            parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                        }
                        : {
                            type: "photo",
                            media: image,
                            caption: formatTelegramMarkdownV2(next, Environment.waitThinkText),
                            parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                        },
                }),
                {
                    method: "editMessageMedia",
                    chatId: this.waitMessage.chat.id,
                    chatType: this.waitMessage.chat.type,
                }
            );
            if (result && result !== true) this.waitMessage = result;
            this.mediaMode = true;
            this.lastSent = next;
            await this.storeMediaMessage(this.waitMessage, attachment);
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            if (!useDocument && isMarkupFailed(e as Error)) {
                try {
                    const result = await this.enqueueTelegramApiCall(
                        () => bot.editMessageMedia({
                            chat_id: this.waitMessage!.chat.id,
                            message_id: this.waitMessage!.message_id,
                            media: {
                                type: "photo",
                                media: image,
                                caption: escapeMarkdownV2Text(next).trim(),
                            },
                        }),
                        {
                            method: "editMessageMedia",
                            chatId: this.waitMessage.chat.id,
                            chatType: this.waitMessage.chat.type,
                        }
                    );
                    if (result && result !== true) this.waitMessage = result;
                    this.mediaMode = true;
                    this.lastSent = next;
                    await this.storeMediaMessage(this.waitMessage, attachment);
                    return;
                } catch (fallbackError) {
                    logError(fallbackError instanceof Error ? fallbackError : String(fallbackError));
                }
            }
            if (useDocument) {
                try {
                    this.waitMessage = await this.sendImageAsDocument(upload!, next);
                    this.mediaMode = true;
                    this.lastSent = next;
                    await this.storeMediaMessage(this.waitMessage, attachment);
                    return;
                } catch (fallbackError) {
                    logError(fallbackError instanceof Error ? fallbackError : String(fallbackError));
                }
            }

            try {
                this.waitMessage = await this.sendFreshImageMessage(image, attachment, next);
                this.mediaMode = true;
                this.lastSent = next;
                await this.storeMediaMessage(this.waitMessage, attachment);
                return;
            } catch (fallbackError) {
                logError(fallbackError instanceof Error ? fallbackError : String(fallbackError));
            }

            if (!message.includes("message is not modified")) logError(e instanceof Error ? e : message);
        } finally {
            if (upload) this.destroyUpload(upload);
        }
    }

    private async sendFreshImageMessage(image: Buffer, attachment: StoredAttachment | undefined, caption: string): Promise<Message> {
        if (this.sendImagesAsDocuments) {
            const upload = this.createImageUpload(image, attachment);
            try {
                return await this.sendImageAsDocumentWithFallback(upload, caption);
            } finally {
                this.destroyUpload(upload);
            }
        }

        try {
            return await this.enqueueTelegramApiCall(
                () => bot.sendPhoto({
                    chat_id: this.sourceMessage.chat.id,
                    photo: image,
                    caption: formatTelegramMarkdownV2(caption, Environment.waitThinkText),
                    parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                    reply_parameters: {message_id: this.sourceMessage.message_id},
                }),
                {
                    method: "sendPhoto",
                    chatId: this.sourceMessage.chat.id,
                    chatType: this.sourceMessage.chat.type,
                }
            );
        } catch (e) {
            if (!isMarkupFailed(e as Error)) throw e;

            return await this.enqueueTelegramApiCall(
                () => bot.sendPhoto({
                    chat_id: this.sourceMessage.chat.id,
                    photo: image,
                    caption: escapeMarkdownV2Text(caption).trim(),
                    reply_parameters: {message_id: this.sourceMessage.message_id},
                }),
                {
                    method: "sendPhoto",
                    chatId: this.sourceMessage.chat.id,
                    chatType: this.sourceMessage.chat.type,
                }
            );
        }
    }

    private async storeMediaMessage(sent: Message | null, attachment?: StoredAttachment): Promise<void> {
        if (!sent) return;

        const stored = await MessageStore.get(sent.chat.id, sent.message_id);

        const next: StoredMessage = {
            chatId: sent.chat.id,
            id: sent.message_id,
            replyToMessageId: sent.reply_to_message?.message_id ?? this.sourceMessage.message_id,
            fromId: sent.from?.id ?? 0,
            text: sent.caption ?? this.visibleText(),
            date: sent.date ?? Math.floor(Date.now() / 1000),
            attachments: attachment
                ? [attachment]
                : stored?.attachments,
            pipelineAudit: stored?.pipelineAudit,
        };

        await MessageStore.put(next);
    }

    private async sendArtifactUnsafe(file: TelegramArtifactFile): Promise<Message | null> {
        if (this.cancelled) return null;

        if (file.sizeBytes > PIPELINE_ATTACHMENT_LIMIT_BYTES) {
            throw new Error(Environment.getTelegramFileTooLargeText(
                file.fileName,
                PIPELINE_ATTACHMENT_LIMIT_BYTES / 1024 / 1024,
            ));
        }

        const caption = file.fileName.slice(0, TELEGRAM_CAPTION_LIMIT);
        const formattedCaption = formatTelegramMarkdownV2(caption);
        const isPhoto = this.isPhotoArtifact(file);

        await this.enqueueTelegramApiCall(
            () => bot.sendChatAction({
                chat_id: this.sourceMessage.chat.id,
                action: isPhoto ? "upload_photo" : "upload_document",
            }),
            {
                method: "sendChatAction",
                chatId: this.sourceMessage.chat.id,
                chatType: this.sourceMessage.chat.type,
            }
        ).catch(logError);

        let sent: Message;
        if (isPhoto) {
            try {
                sent = await this.enqueueTelegramApiCall(
                    async () => {
                        const upload = this.createArtifactUpload(file);
                        try {
                            return await bot.sendPhoto({
                                chat_id: this.sourceMessage.chat.id,
                                photo: upload,
                                caption: formattedCaption,
                                parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                                reply_parameters: {message_id: this.sourceMessage.message_id},
                            });
                        } finally {
                            this.destroyUpload(upload);
                        }
                    },
                    {
                        method: "sendPhoto",
                        chatId: this.sourceMessage.chat.id,
                        chatType: this.sourceMessage.chat.type,
                    }
                );
            } catch (e) {
                logError(e instanceof Error ? e : String(e));
                sent = await this.sendArtifactAsDocument(file, caption);
            }
        } else {
            sent = await this.sendArtifactAsDocument(file, caption);
        }

        await this.storeArtifactMessage(sent, file);
        this.recordOutputAttachment({
            artifactKind: "generated_file",
            fileName: file.fileName,
            mimeType: file.mimeType,
            sizeBytes: file.sizeBytes,
            messageId: sent.message_id,
        });
        return sent;
    }

    private isPhotoArtifact(file: TelegramArtifactFile): boolean {
        if (this.sendImagesAsDocuments) return false;
        return file.kind === "image"
            && file.sizeBytes <= TELEGRAM_PHOTO_LIMIT_BYTES
            && ["image/jpeg", "image/png", "image/webp"].includes((file.mimeType || "").toLowerCase());
    }

    private createImageUpload(image: Buffer, attachment?: StoredAttachment): FileOptions {
        if (attachment?.cachePath && fs.existsSync(attachment.cachePath)) {
            return new FileOptions(fs.createReadStream(attachment.cachePath), {
                filename: attachment.fileName || path.basename(attachment.cachePath),
                contentType: attachment.mimeType || "application/octet-stream",
            });
        }

        return new FileOptions(image, {
            filename: attachment?.fileName ?? `image_${Date.now()}.png`,
            contentType: attachment?.mimeType || "image/png",
        });
    }

    private createArtifactUpload(file: TelegramArtifactFile): FileOptions {
        return new FileOptions(fs.createReadStream(file.path), {
            filename: file.fileName,
            contentType: file.mimeType || "application/octet-stream",
        });
    }

    private destroyUpload(upload: FileOptions): void {
        if ("destroy" in upload.file && typeof upload.file.destroy === "function") {
            upload.file.destroy();
        }
    }

    private async sendImageAsDocument(upload: FileOptions, caption: string): Promise<Message> {
        return this.enqueueTelegramApiCall(
            () => bot.sendDocument({
                chat_id: this.sourceMessage.chat.id,
                document: upload,
                caption: formatTelegramMarkdownV2(caption, Environment.waitThinkText),
                parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                reply_parameters: {message_id: this.sourceMessage.message_id},
            }),
            {
                method: "sendDocument",
                chatId: this.sourceMessage.chat.id,
                chatType: this.sourceMessage.chat.type,
            }
        );
    }

    private async sendImageAsDocumentWithFallback(upload: FileOptions, caption: string): Promise<Message> {
        try {
            return await this.sendImageAsDocument(upload, caption);
        } catch (e) {
            if (!isMarkupFailed(e as Error)) throw e;

            return await this.enqueueTelegramApiCall(
                () => bot.sendDocument({
                    chat_id: this.sourceMessage.chat.id,
                    document: upload,
                    caption: escapeMarkdownV2Text(caption).trim(),
                    reply_parameters: {message_id: this.sourceMessage.message_id},
                }),
                {
                    method: "sendDocument",
                    chatId: this.sourceMessage.chat.id,
                    chatType: this.sourceMessage.chat.type,
                }
            );
        }
    }

    private async sendArtifactAsDocument(file: TelegramArtifactFile, caption: string): Promise<Message> {
        return this.enqueueTelegramApiCall(
            async () => {
                const upload = this.createArtifactUpload(file);
                try {
                    return await bot.sendDocument({
                        chat_id: this.sourceMessage.chat.id,
                        document: upload,
                        caption: formatTelegramMarkdownV2(caption),
                        parse_mode: TELEGRAM_MARKDOWN_V2_PARSE_MODE,
                        reply_parameters: {message_id: this.sourceMessage.message_id},
                    });
                } finally {
                    this.destroyUpload(upload);
                }
            },
            {
                method: "sendDocument",
                chatId: this.sourceMessage.chat.id,
                chatType: this.sourceMessage.chat.type,
            }
        );
    }

    private async storeArtifactMessage(sent: Message, file: TelegramArtifactFile): Promise<void> {
        const photo = sent.photo?.[sent.photo.length - 1];
        const attachmentKind: StoredAttachmentKind = file.kind === "image" ? "image" : "document";
        const attachment: StoredAttachment = {
            kind: attachmentKind,
            fileId: sent.document?.file_id ?? photo?.file_id ?? file.path,
            fileUniqueId: sent.document?.file_unique_id ?? photo?.file_unique_id,
            fileName: file.fileName,
            mimeType: file.mimeType,
            cachePath: file.path,
            sizeBytes: file.sizeBytes,
            scope: "bot_output",
            artifactKind: "generated_file",
        };

        const stored: StoredMessage = {
            chatId: sent.chat.id,
            id: sent.message_id,
            replyToMessageId: sent.reply_to_message?.message_id ?? this.sourceMessage.message_id,
            fromId: sent.from?.id ?? 0,
            text: sent.caption ?? file.fileName,
            date: sent.date ?? Math.floor(Date.now() / 1000),
            attachments: [attachment],
        };

        await MessageStore.put(stored);
    }

    async storeInternalAttachment(attachment: StoredAttachment): Promise<void> {
        if (!this.waitMessage) return;

        const stored = await MessageStore.get(this.waitMessage.chat.id, this.waitMessage.message_id);
        await MessageStore.put({
            chatId: this.waitMessage.chat.id,
            id: this.waitMessage.message_id,
            replyToMessageId: this.waitMessage.reply_to_message?.message_id ?? this.sourceMessage.message_id,
            fromId: this.waitMessage.from?.id ?? 0,
            text: this.visibleText(),
            date: this.waitMessage.date ?? Math.floor(Date.now() / 1000),
            attachments: [
                ...(stored?.attachments ?? []),
                attachment,
            ],
            pipelineAudit: stored?.pipelineAudit,
        });
    }

    async storePipelineAudit(events: StoredMessage["pipelineAudit"]): Promise<void> {
        if (!this.waitMessage || !events?.length) return;

        const stored = await MessageStore.get(this.waitMessage.chat.id, this.waitMessage.message_id);
        await MessageStore.put({
            chatId: this.waitMessage.chat.id,
            id: this.waitMessage.message_id,
            replyToMessageId: this.waitMessage.reply_to_message?.message_id ?? this.sourceMessage.message_id,
            fromId: this.waitMessage.from?.id ?? 0,
            text: this.visibleText(),
            date: this.waitMessage.date ?? Math.floor(Date.now() / 1000),
            attachments: stored?.attachments,
            pipelineAudit: [
                ...(stored?.pipelineAudit ?? []),
                ...events,
            ],
        });
    }

    async finish(removeKeyboard = true): Promise<void> {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;

        if (this.cancelled) {
            await this.flush(removeKeyboard ? this.regenerateKeyboard() : this.keyboard(), true);
            await this.store();
            return;
        }

        if (Environment.SEND_TIME_TOOK) {
            const diff = Date.now() - this.startedAt;
            if (this.text.length + 32 < this.telegramTextLimit) this.text += `\n\n⏱️ ${diff}ms`;
        }

        this.clearStatus();
        await this.flush(removeKeyboard ? this.regenerateKeyboard() : this.keyboard(), true);

        await this.store();
    }

    async discardResponseMessage(): Promise<void> {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        if (this.waitMessage) {
            try {
                await this.enqueueTelegramApiCall(
                    () => bot.deleteMessage({
                        chat_id: this.waitMessage!.chat.id,
                        message_id: this.waitMessage!.message_id,
                    }),
                    {method: "deleteMessage", chatId: this.waitMessage.chat.id, chatType: this.waitMessage.chat.type}
                );
                await MessageStore.delete(this.waitMessage.chat.id, this.waitMessage.message_id);
            } catch (e) {
                logError(e instanceof Error ? e : String(e));
            }
            this.waitMessage = null;
        }
    }

    async fail(error: Error | string | object | null | undefined): Promise<void> {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this.status = "";
        const errorMsg = error instanceof Error ? error.message : String(error ?? "");
        // Extract original error if this is a PipelineRequestFailure wrapper
        let detail = "";
        if (error instanceof Error && "originalError" in error && (error as any).originalError) {
            const orig = (error as any).originalError;
            const origMsg = orig instanceof Error ? orig.message : String(orig);
            if (origMsg && origMsg !== errorMsg) {
                detail = `\n📋 ${origMsg.length > 300 ? origMsg.substring(0, 300) + "..." : origMsg}`;
            }
        }
        if (this.text) {
            // Append error indicator to existing partial text
            this.text += `\n\n⚠️ ${errorMsg}${detail}`;
        } else {
            // No text yet — show full error
            this.text = `⚠️ ${errorMsg}${detail}`;
        }
        await this.flush(this.regenerateKeyboard(), true);
    }

    private async store(): Promise<void> {
        if (!this.waitMessage) return;
        try {
            await MessageStore.put({...this.waitMessage, text: this.lastSent || this.visibleText()} as Message);
        } catch (e) {
            logError(e instanceof Error ? e : String(e));
        }
    }

}
