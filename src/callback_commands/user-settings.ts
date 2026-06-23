import type {CallbackQuery} from "typescript-telegram-bot-api";
import {CallbackCommand} from "../base/callback-command.js";
import {UserStore} from "../common/user-store.js";
import {MessageStore} from "../common/message-store.js";
import {
    AI_MEDIA_BEHAVIOR_IGNORE,
    ensureValidUserAiSettings,
    normalizeAiContextSizeChoice,
    normalizeAiImageOutputMode,
    normalizeAiMediaBehavior,
    normalizeAiResponseLanguage,
    normalizeAiVoiceMode,
    normalizeInterfaceLanguage,
    resolveInterfaceLocaleForUser,
    setUserAiChatOnlyMode,
    setUserAiContextSizeChoice,
    setUserAiImageOutputMode,
    setUserAiProviderChoice,
    setUserAiResponseLanguage,
    setUserAiVideoMediaBehavior,
    setUserAiVoiceLikeMediaBehavior,
    setUserAiVoiceMode,
    setUserInterfaceLanguage,
    type UserTier,
} from "../common/user-ai-settings.js";
import {buildUserSettingsKeyboard, formatUserSettingsText, parseUserSettingsCallbackData, USER_SETTINGS_CALLBACK_PREFIX} from "../common/user-settings-view.js";
import type {UserSettingsScreen} from "../common/user-settings-view.js";
import {
    buildProviderInstanceAdminPromptText,
    buildProviderInstanceDeleteKeyboard,
    buildProviderInstanceDetailKeyboard,
    buildProviderInstanceTiersKeyboard,
    buildProviderInstanceTypeKeyboard,
    buildProviderInstancesListKeyboard,
    formatProviderInstanceDetailText,
    formatProviderInstancesListText,
    normalizeProviderInstanceAdminPromptValue,
    normalizeProviderInstanceType,
    parseProviderInstanceAdminPromptText,
} from "../common/provider-instance-admin.js";
import {DatabaseManager} from "../db/database-manager.js";
import {editMessageText, ignoreIfNotChanged, logError, replyToMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";
import {Localization} from "../common/localization.js";
import {bot} from "../index.js";
import {enqueueTelegramApiCall} from "../util/telegram-api-queue.js";

function isProviderAdmin(userId: number): boolean {
    return userId === Environment.CREATOR_ID || Environment.ADMIN_IDS.has(userId);
}

function parseAdminValue(value: string | undefined): {providerInstanceId: number; extra?: string} | null {
    if (!value) return null;
    const [idValue, extra] = value.split(":");
    const providerInstanceId = Number(idValue);
    if (!Number.isSafeInteger(providerInstanceId) || providerInstanceId <= 0) return null;
    return {providerInstanceId, extra};
}

async function renderProviderAdminList(message: CallbackQuery["message"], userId: number): Promise<void> {
    if (!message) return;

    const instances = await DatabaseManager.getAllAiProviderInstances();
    await editMessageText({
        chat_id: message.chat.id,
        message_id: message.message_id,
        text: formatProviderInstancesListText(instances),
        reply_markup: buildProviderInstancesListKeyboard(userId, instances),
    }).catch(ignoreIfNotChanged).catch(logError);
}

async function renderProviderAdminDetail(message: CallbackQuery["message"], userId: number, providerInstanceId: number): Promise<void> {
    if (!message) return;

    const instance = await DatabaseManager.getAiProviderInstanceById(providerInstanceId);
    if (!instance) {
        await renderProviderAdminList(message, userId);
        return;
    }

    await editMessageText({
        chat_id: message.chat.id,
        message_id: message.message_id,
        text: formatProviderInstanceDetailText(instance),
        reply_markup: buildProviderInstanceDetailKeyboard(userId, instance),
    }).catch(ignoreIfNotChanged).catch(logError);
}

async function renderProviderTypeSelection(message: CallbackQuery["message"], userId: number, providerInstanceId: number): Promise<void> {
    if (!message) return;

    const instance = await DatabaseManager.getAiProviderInstanceById(providerInstanceId);
    if (!instance) {
        await renderProviderAdminList(message, userId);
        return;
    }

    await editMessageText({
        chat_id: message.chat.id,
        message_id: message.message_id,
        text: formatProviderInstanceDetailText(instance),
        reply_markup: buildProviderInstanceTypeKeyboard(userId, instance),
    }).catch(ignoreIfNotChanged).catch(logError);
}

async function renderProviderTiersSelection(message: CallbackQuery["message"], userId: number, providerInstanceId: number): Promise<void> {
    if (!message) return;

    const instance = await DatabaseManager.getAiProviderInstanceById(providerInstanceId);
    if (!instance) {
        await renderProviderAdminList(message, userId);
        return;
    }

    await editMessageText({
        chat_id: message.chat.id,
        message_id: message.message_id,
        text: formatProviderInstanceDetailText(instance),
        reply_markup: buildProviderInstanceTiersKeyboard(userId, instance),
    }).catch(ignoreIfNotChanged).catch(logError);
}

async function renderProviderDeleteConfirm(message: CallbackQuery["message"], userId: number, providerInstanceId: number): Promise<void> {
    if (!message) return;

    const instance = await DatabaseManager.getAiProviderInstanceById(providerInstanceId);
    if (!instance) {
        await renderProviderAdminList(message, userId);
        return;
    }

    await editMessageText({
        chat_id: message.chat.id,
        message_id: message.message_id,
        text: `Delete provider instance #${instance.id}?\n\n${formatProviderInstanceDetailText(instance)}`,
        reply_markup: buildProviderInstanceDeleteKeyboard(userId, instance),
    }).catch(ignoreIfNotChanged).catch(logError);
}

async function sendProviderAdminPrompt(message: CallbackQuery["message"], userId: number, providerInstanceId: number, field: Parameters<typeof buildProviderInstanceAdminPromptText>[1]): Promise<void> {
    if (!message) return;

    const instance = await DatabaseManager.getAiProviderInstanceById(providerInstanceId);
    if (!instance) {
        await renderProviderAdminList(message, userId);
        return;
    }

    await replyToMessage({
        message,
        text: buildProviderInstanceAdminPromptText(instance, field),
    }).catch(logError);
}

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

        if (parsed.screen === "providers") {
            if (!isProviderAdmin(query.from.id)) return;
            await renderProviderAdminList(message, query.from.id);
            return;
        }

        if (parsed.screen === "providerCreate") {
            if (!isProviderAdmin(query.from.id)) return;
            const created = await DatabaseManager.createAiProviderInstance({});
            await renderProviderAdminDetail(message, query.from.id, created.id);
            return;
        }

        if (parsed.screen === "provider" && parsed.providerInstanceChoice !== undefined) {
            const result = await setUserAiProviderChoice(query.from.id, parsed.providerInstanceChoice);
            settings = result.settings;
            screen = "provider";
        }

        if (parsed.screen === "providerDetail" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            const providerInstanceId = Number(parsed.value);
            if (Number.isSafeInteger(providerInstanceId) && providerInstanceId > 0) {
                await renderProviderAdminDetail(message, query.from.id, providerInstanceId);
            }
            return;
        }

        if (parsed.screen === "providerType" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            const parsedValue = parseAdminValue(parsed.value);
            if (!parsedValue) return;

            if (parsedValue.extra) {
                const providerType = normalizeProviderInstanceType(parsedValue.extra);
                if (providerType) {
                    const updated = await DatabaseManager.updateAiProviderInstance(parsedValue.providerInstanceId, {providerType, configJson: "{}"});
                    if (updated) {
                        await renderProviderAdminDetail(message, query.from.id, updated.id);
                    }
                }
            } else {
                await renderProviderTypeSelection(message, query.from.id, parsedValue.providerInstanceId);
            }
            return;
        }

        if (parsed.screen === "providerEnabled" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            const providerInstanceId = Number(parsed.value);
            const current = await DatabaseManager.getAiProviderInstanceById(providerInstanceId);
            if (current) {
                await DatabaseManager.updateAiProviderInstance(providerInstanceId, {enabled: !current.enabled});
                await renderProviderAdminDetail(message, query.from.id, providerInstanceId);
            }
            return;
        }

        if (parsed.screen === "providerSortOrder" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            await sendProviderAdminPrompt(message, query.from.id, Number(parsed.value), "sortOrder");
            return;
        }

        if (parsed.screen === "providerDefault" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            const providerInstanceId = Number(parsed.value);
            const current = await DatabaseManager.getAiProviderInstanceById(providerInstanceId);
            if (current) {
                await DatabaseManager.updateAiProviderInstance(providerInstanceId, {isDefault: !current.isDefault});
                await renderProviderAdminDetail(message, query.from.id, providerInstanceId);
            }
            return;
        }

        if (parsed.screen === "providerDisplayName" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            await sendProviderAdminPrompt(message, query.from.id, Number(parsed.value), "displayName");
            return;
        }

        if (parsed.screen === "providerLegacyKey" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            await sendProviderAdminPrompt(message, query.from.id, Number(parsed.value), "legacyKey");
            return;
        }

        if (parsed.screen === "providerBaseUrl" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            await sendProviderAdminPrompt(message, query.from.id, Number(parsed.value), "baseUrl");
            return;
        }

        if (parsed.screen === "providerConfigJson" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            await sendProviderAdminPrompt(message, query.from.id, Number(parsed.value), "configJson");
            return;
        }

        // Model
        if (parsed.screen === "providerModel" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            await sendProviderAdminPrompt(message, query.from.id, Number(parsed.value), "model");
            return;
        }

        // API Key
        if (parsed.screen === "providerApiKey" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            await sendProviderAdminPrompt(message, query.from.id, Number(parsed.value), "apiKey");
            return;
        }

        if (parsed.screen === "providerTiers" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            const parsedValue = parseAdminValue(parsed.value);
            if (!parsedValue) return;

            if (parsedValue.extra) {
                if (parsedValue.extra !== "creator" && parsedValue.extra !== "admin" && parsedValue.extra !== "user") {
                    return;
                }
                const current = await DatabaseManager.getAiProviderInstanceById(parsedValue.providerInstanceId);
                if (current) {
                    const nextTiers: UserTier[] = current.tiers.includes(parsedValue.extra as UserTier)
                        ? current.tiers.filter(tier => tier !== parsedValue.extra)
                        : [...current.tiers, parsedValue.extra as UserTier];
                    await DatabaseManager.updateAiProviderInstance(parsedValue.providerInstanceId, {tiers: nextTiers});
                    await renderProviderTiersSelection(message, query.from.id, parsedValue.providerInstanceId);
                }
            } else {
                await renderProviderTiersSelection(message, query.from.id, parsedValue.providerInstanceId);
            }
            return;
        }

        if (parsed.screen === "providerDelete" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            const providerInstanceId = Number(parsed.value);
            await renderProviderDeleteConfirm(message, query.from.id, providerInstanceId);
            return;
        }

        if (parsed.screen === "providerDeleteConfirm" && parsed.value) {
            if (!isProviderAdmin(query.from.id)) return;
            const providerInstanceId = Number(parsed.value);
            await DatabaseManager.deleteAiProviderInstance(providerInstanceId);
            await renderProviderAdminList(message, query.from.id);
            return;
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
            const behavior = normalizeAiMediaBehavior(parsed.voiceMediaBehavior);
            if (behavior) {
                const result = await setUserAiVoiceLikeMediaBehavior(query.from.id, behavior);
                settings = result.settings;
            }
            screen = "voiceMedia";
        }

        if (parsed.screen === "videoMedia" && parsed.videoMediaBehavior) {
            const behavior = normalizeAiMediaBehavior(parsed.videoMediaBehavior);
            if (behavior) {
                const result = await setUserAiVideoMediaBehavior(query.from.id, behavior);
                settings = result.settings;
            }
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
