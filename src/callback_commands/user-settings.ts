import type {CallbackQuery} from "typescript-telegram-bot-api";
import {CallbackCommand} from "../base/callback-command";
import {UserStore} from "../common/user-store";
import {MessageStore} from "../common/message-store";
import {
    AI_MEDIA_BEHAVIOR_IGNORE,
    ensureValidUserAiSettings,
    normalizeAiContextSizeChoice,
    normalizeAiImageOutputMode,
    normalizeAiProviderChoice,
    normalizeAiResponseLanguage,
    normalizeAiVoiceMode,
    normalizeInterfaceLanguage,
    setUserAiChatOnlyMode,
    resolveInterfaceLocaleForUser,
    setUserAiContextSizeChoice,
    setUserAiImageOutputMode,
    setUserAiProviderChoice,
    setUserAiResponseLanguage,
    setUserAiVideoMediaBehavior,
    setUserAiVoiceLikeMediaBehavior,
    setUserAiVoiceMode,
    setUserInterfaceLanguage,
} from "../common/user-ai-settings";
import {buildUserSettingsKeyboard, formatUserSettingsText, parseUserSettingsCallbackData, USER_SETTINGS_CALLBACK_PREFIX} from "../common/user-settings-view";
import type {UserSettingsScreen} from "../common/user-settings-view";
import {editMessageText, ignoreIfNotChanged, logError} from "../util/utils";
import {Environment} from "../common/environment";
import {Localization} from "../common/localization";
import {bot} from "../index";
import {enqueueTelegramApiCall} from "../util/telegram-api-queue";

export class UserSettingsCallback extends CallbackCommand {
    override data = USER_SETTINGS_CALLBACK_PREFIX;
    override text = Environment.userSettingsCallbackText;

    override async execute(query: CallbackQuery): Promise<void> {
        if (!query.message || !query.data) return;

        const message = query.message;
        const parsed = parseUserSettingsCallbackData(query.data);
        if (!parsed || parsed.userId !== query.from.id) return;

        await UserStore.put(query.from);

        let screen: UserSettingsScreen = parsed.screen;
        let settings = await ensureValidUserAiSettings(query.from.id);

        if (parsed.screen === "close") {
            await enqueueTelegramApiCall(
                () => bot.deleteMessage({
                    chat_id: message.chat.id,
                    message_id: message.message_id,
                }),
                {method: "deleteMessage", chatId: message.chat.id, chatType: message.chat.type}
            ).then(() => MessageStore.delete(message.chat.id, message.message_id)).catch(logError);
            return;
        }

        if (parsed.screen === "provider" && parsed.providerChoice) {
            const choice = normalizeAiProviderChoice(parsed.providerChoice);
            if (choice) {
                const result = await setUserAiProviderChoice(query.from.id, choice);
                settings = result.settings;
            }
            screen = "provider";
        }

        if (parsed.screen === "interfaceLanguage" && parsed.interfaceLanguage) {
            const language = normalizeInterfaceLanguage(parsed.interfaceLanguage);
            if (language) {
                const result = await setUserInterfaceLanguage(query.from.id, language);
                settings = result.settings;
            }
            screen = "interfaceLanguage";
        }

        if (parsed.screen === "responseLanguage" && parsed.responseLanguage) {
            const language = normalizeAiResponseLanguage(parsed.responseLanguage);
            if (language) {
                const result = await setUserAiResponseLanguage(query.from.id, language);
                settings = result.settings;
            }
            screen = "responseLanguage";
        }

        if (parsed.screen === "contextSize" && parsed.contextSizeChoice) {
            const choice = normalizeAiContextSizeChoice(parsed.contextSizeChoice);
            if (choice || choice === -1) {
                const result = await setUserAiContextSizeChoice(query.from.id, choice);
                settings = result.settings;
            }
            screen = "contextSize";
        }

        if (parsed.screen === "voiceMode" && parsed.voiceMode) {
            const mode = normalizeAiVoiceMode(parsed.voiceMode);
            if (mode) {
                const result = await setUserAiVoiceMode(query.from.id, mode);
                settings = result.settings;
            }
            screen = "voiceMode";
        }

        if (parsed.screen === "voiceSettings") {
            screen = "voiceSettings";
        }

        if (parsed.screen === "voiceMedia" && parsed.voiceMediaBehavior) {
            const result = await setUserAiVoiceLikeMediaBehavior(query.from.id, parsed.voiceMediaBehavior);
            settings = result.settings;
            screen = "voiceMedia";
        }

        if (parsed.screen === "videoMedia" && parsed.videoMediaBehavior) {
            const result = await setUserAiVideoMediaBehavior(query.from.id, parsed.videoMediaBehavior);
            settings = result.settings;
            screen = "videoMedia";
        }

        if (parsed.screen === "imageOutput" && parsed.imageOutputMode) {
            const mode = normalizeAiImageOutputMode(parsed.imageOutputMode);
            if (mode) {
                const result = await setUserAiImageOutputMode(query.from.id, mode);
                settings = result.settings;
            }
            screen = "imageOutput";
        }

        if (parsed.screen === "chatOnly" && parsed.chatOnly !== undefined) {
            const result = await setUserAiChatOnlyMode(query.from.id, parsed.chatOnly === "1");
            settings = result.settings;
            screen = "chatOnly";
        }

        if (parsed.screen === "ignoreVoice" && parsed.ignoreVoice !== undefined) {
            if (parsed.ignoreVoice === "1") {
                const result = await setUserAiVoiceLikeMediaBehavior(query.from.id, AI_MEDIA_BEHAVIOR_IGNORE);
                settings = result.settings;
            }
            screen = "voiceSettings";
        }

        if (parsed.screen === "ignoreVideo" && parsed.ignoreVideo !== undefined) {
            if (parsed.ignoreVideo === "1") {
                const result = await setUserAiVideoMediaBehavior(query.from.id, AI_MEDIA_BEHAVIOR_IGNORE);
                settings = result.settings;
            }
            screen = "voiceSettings";
        }

        const locale = await resolveInterfaceLocaleForUser(query.from.id, query.from.language_code);

        await Localization.runWithLocale(locale, () => editMessageText({
            chat_id: message.chat.id,
            message_id: message.message_id,
            text: formatUserSettingsText(settings, screen),
            reply_markup: buildUserSettingsKeyboard(settings, screen),
        })).catch(ignoreIfNotChanged).catch(logError);
    }
}
