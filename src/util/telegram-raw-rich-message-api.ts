import axios from "axios";
import type {InlineKeyboardMarkup, Message} from "typescript-telegram-bot-api";
import {Environment} from "../common/environment";
import {enqueueTelegramApiCall} from "./telegram-api-queue";

type TelegramRawBotApiResponse<T> = {
    ok: boolean;
    result: T;
    description?: string;
};

type TelegramRawRichMessage = {
    markdown: string;
};

export class TelegramRawRichMessageApi {
    async sendRichReply(options: {
        chatId: number;
        chatType?: Message["chat"]["type"];
        replyToMessageId: number;
        text: string;
        replyMarkup?: InlineKeyboardMarkup;
    }): Promise<Message> {
        return enqueueTelegramApiCall(
            () => this.callTelegramMethod<Message>("sendRichMessage", {
                chat_id: options.chatId,
                reply_parameters: {message_id: options.replyToMessageId},
                rich_message: this.richMessage(options.text),
                ...(options.replyMarkup ? {reply_markup: options.replyMarkup} : {}),
            }),
            {
                method: "sendRichMessage",
                chatId: options.chatId,
                chatType: options.chatType,
            }
        );
    }

    async editMessageText(options: {
        chatId: number;
        chatType?: Message["chat"]["type"];
        messageId: number;
        text: string;
        replyMarkup?: InlineKeyboardMarkup;
    }): Promise<Message | true> {
        return enqueueTelegramApiCall(
            () => this.callTelegramMethod<Message | true>("editMessageText", {
                chat_id: options.chatId,
                message_id: options.messageId,
                rich_message: this.richMessage(options.text),
                ...(options.replyMarkup ? {reply_markup: options.replyMarkup} : {}),
            }),
            {
                method: "editMessageText",
                chatId: options.chatId,
                chatType: options.chatType,
            }
        );
    }

    private richMessage(text: string): TelegramRawRichMessage {
        return {markdown: text};
    }

    private methodUrl(methodName: string): string {
        const testPath = Environment.TEST_ENVIRONMENT ? "/test" : "";
        return `https://api.telegram.org/bot${Environment.BOT_TOKEN}${testPath}/${methodName}`;
    }

    private async callTelegramMethod<T>(methodName: string, payload: Record<string, unknown>): Promise<T> {
        try {
            const response = await axios.post<TelegramRawBotApiResponse<T>>(this.methodUrl(methodName), payload);

            if (!response.data.ok) {
                throw new Error(response.data.description ?? `Telegram Bot API ${methodName} failed`);
            }

            return response.data.result;
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const description = typeof error.response?.data === "object" && error.response?.data && "description" in error.response.data
                    ? String(error.response.data.description)
                    : undefined;
                throw new Error(description ?? error.message, {cause: error});
            }

            throw error;
        }
    }
}
