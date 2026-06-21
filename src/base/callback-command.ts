/* eslint-disable no-unused-vars */
import type {CallbackQuery, InlineKeyboardButton} from "typescript-telegram-bot-api";
import type {Requirements} from "./requirements.js";
import {bot} from "../index.js";
import {logError} from "../util/utils.js";
import {enqueueTelegramApiCall} from "../util/telegram-api-queue.js";

export abstract class CallbackCommand {

    abstract text: string;
    abstract data: string;
    requirements?: Requirements | null = null;

    abstract execute(query: CallbackQuery): Promise<void>;

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    afterExecute(_query: CallbackQuery): Promise<void> {
        return Promise.resolve();
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    protected getOptions(query: CallbackQuery): AnswerCallbackQueryOptions {
        return {callback_query_id: query.id};
    }

    async answerCallbackQuery(query: CallbackQuery): Promise<void> {
        enqueueTelegramApiCall(
            () => bot.answerCallbackQuery(this.getOptions(query)),
            {method: "answerCallbackQuery", skipPerChatLimit: true}
        ).catch(logError);
    }

    asButton(): InlineKeyboardButton {
        return {
            text: this.text,
            callback_data: this.data
        };
    }
}

export interface AnswerCallbackQueryOptions {
    callback_query_id: string;
    text?: string;
    show_alert?: boolean;
    url?: string;
    cache_time?: number;
}
