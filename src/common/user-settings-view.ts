import type {InlineKeyboardMarkup} from "typescript-telegram-bot-api";
import {Environment} from "./environment.js";
import {aiProviderDisplayName} from "../model/ai-provider.js";
import {DEFAULT_AI_PROVIDER_CHOICE, getContextSizeLabel, getInterfaceLanguageLabel, getMediaBehaviorLabel, getProviderChoiceLabel, getResponseLanguageLabel, getImageOutputModeLabel, getVoiceModeLabel, getUserAiMediaBehaviorChoices, getUserLanguageChoices} from "./user-ai-settings.js";
import type {EffectiveUserAiSettings, UserAiContextSizeChoice, UserAiImageOutputMode, UserAiMediaBehavior, UserAiProviderInstanceChoice, UserAiResponseLanguage, UserAiVoiceMode, UserInterfaceLanguage} from "./user-ai-settings.js";

export const USER_SETTINGS_CALLBACK_PREFIX = "/settings";

export type UserSettingsScreen = "main" | "provider" | "interfaceLanguage" | "responseLanguage" | "contextSize" | "voiceSettings" | "voiceMode" | "voiceMedia" | "videoMedia" | "ignoreVoice" | "ignoreVideo" | "imageOutput" | "chatOnly" | "close" | "providers" | "providerDetail" | "providerType" | "providerDisplayName" | "providerEnabled" | "providerSortOrder" | "providerDefault" | "providerLegacyKey" | "providerConfigJson" | "providerTiers" | "providerDelete" | "providerDeleteConfirm" | "providerCreate" | "providerBaseUrl" | "providerModel" | "providerApiKey";

function tierLabel(tier: EffectiveUserAiSettings["tier"]): string {
    const labels: Record<EffectiveUserAiSettings["tier"], string> = {
        creator: Environment.userSettingsCreatorTierText,
        admin: Environment.userSettingsAdminTierText,
        user: Environment.userSettingsUserTierText,
    };

    return labels[tier];
}

function callbackData(settings: EffectiveUserAiSettings, screen: UserSettingsScreen, value?: string | number): string {
    return [USER_SETTINGS_CALLBACK_PREFIX, String(settings.userId), screen, value].filter(Boolean).join(" ");
}

function selectedText(selected: boolean, text: string): string {
    return selected ? Environment.getUserSettingsSelectedText(text) : text;
}

function currentProviderText(settings: EffectiveUserAiSettings): string {
    if (settings.providerInstanceChoice !== DEFAULT_AI_PROVIDER_CHOICE) {
        const instance = settings.availableProviderInstances.find(item => item.id === settings.providerInstanceChoice);
        if (instance) {
            const status = instance.enabled ? "" : " (disabled)";
            return `${instance.displayName} · ${aiProviderDisplayName(instance.providerType)} · #${instance.id}${status}`;
        }
    }

    return `${getProviderChoiceLabel(DEFAULT_AI_PROVIDER_CHOICE)} (${getProviderChoiceLabel(Environment.DEFAULT_AI_PROVIDER)})`;
}

function boolValueText(value: boolean): string {
    return value ? "On" : "Off";
}

function normalizeUserSettingsScreen(screenValue: string | undefined): UserSettingsScreen | null {
    if (!screenValue) return "main";

    switch (screenValue) {
        case "language":
            return "responseLanguage";
        case "voice":
            return "voiceSettings";
        case "main":
        case "provider":
        case "interfaceLanguage":
        case "responseLanguage":
        case "contextSize":
        case "voiceSettings":
        case "voiceMode":
        case "voiceMedia":
        case "videoMedia":
        case "ignoreVoice":
        case "ignoreVideo":
        case "imageOutput":
        case "chatOnly":
        case "close":
        case "providers":
        case "providerDetail":
        case "providerType":
        case "providerDisplayName":
        case "providerEnabled":
        case "providerSortOrder":
        case "providerDefault":
        case "providerLegacyKey":
        case "providerConfigJson":
        case "providerTiers":
        case "providerDelete":
        case "providerDeleteConfirm":
        case "providerCreate":
        case "providerBaseUrl":
        case "providerModel":
        case "providerApiKey":
            return screenValue;
        default:
            return null;
    }
}

function mediaBehaviorText(value: UserAiMediaBehavior | undefined): string {
    return value ? getMediaBehaviorLabel(value) : "";
}

function renderMediaBehaviorKeyboard(
    settings: EffectiveUserAiSettings,
    screen: "voiceMedia" | "videoMedia",
    value: UserAiMediaBehavior | undefined,
): InlineKeyboardMarkup {
    return {
        inline_keyboard: [
            ...getUserAiMediaBehaviorChoices().map(choice => [{
                text: selectedText(value === choice, getMediaBehaviorLabel(choice)),
                callback_data: callbackData(settings, screen, choice),
            }]),
            [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "voiceSettings")}],
        ],
    };
}

export function formatUserSettingsText(settings: EffectiveUserAiSettings, screen: UserSettingsScreen = "main"): string {
    const title = Environment.getUserSettingsTitle(screen);

    return [
        title,
        "",
        Environment.getUserSettingsFieldText(Environment.userSettingsTierLabel, tierLabel(settings.tier)),
        Environment.getUserSettingsFieldText(Environment.userSettingsAiProviderLabel, currentProviderText(settings)),
        Environment.getUserSettingsFieldText(Environment.userSettingsInterfaceLanguageLabel, getInterfaceLanguageLabel(settings.interfaceLanguage)),
        Environment.getUserSettingsFieldText(Environment.userSettingsResponseLanguageLabel, getResponseLanguageLabel(settings.responseLanguage)),
        Environment.getUserSettingsFieldText(Environment.userSettingsContextSizeLabel, getContextSizeLabel(settings.contextSizeChoice)),
        Environment.getUserSettingsFieldText(Environment.userSettingsVoiceModeLabel, getVoiceModeLabel(settings.voiceMode)),
        Environment.getUserSettingsFieldText(Environment.userSettingsVoiceCategoryLabel, "Open"),
        Environment.getUserSettingsFieldText(Environment.userSettingsImageOutputLabel, getImageOutputModeLabel(settings.imageOutputMode)),
        Environment.getUserSettingsFieldText("Agentic mode", boolValueText(!settings.chatOnlyMode)),
    ].join("\n");
}

export function buildUserSettingsKeyboard(settings: EffectiveUserAiSettings, screen: UserSettingsScreen = "main"): InlineKeyboardMarkup {
    if (screen === "providers") {
        return {
            inline_keyboard: [
                [{text: "Create provider", callback_data: callbackData(settings, "providerCreate")}],
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "main")}],
            ],
        };
    }

    if (screen === "provider") {
        return {
            inline_keyboard: [
                ...settings.availableProviderInstanceChoices.map(choice => {
                    const text = choice === DEFAULT_AI_PROVIDER_CHOICE
                        ? currentProviderText({...settings, providerInstanceChoice: DEFAULT_AI_PROVIDER_CHOICE})
                        : (() => {
                            const instance = settings.availableProviderInstances.find(item => item.id === choice);
                            return instance ? `${instance.displayName} · ${aiProviderDisplayName(instance.providerType)} · #${instance.id}` : String(choice);
                        })();

                    return [{
                        text: selectedText(settings.providerInstanceChoice === choice, text),
                        callback_data: callbackData(settings, "provider", choice),
                    }];
                }),
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "main")}],
            ],
        };
    }

    if (screen === "providerDetail" || screen === "providerType" || screen === "providerDisplayName" || screen === "providerEnabled" || screen === "providerSortOrder" || screen === "providerDefault" || screen === "providerLegacyKey" || screen === "providerConfigJson" || screen === "providerTiers" || screen === "providerDelete" || screen === "providerDeleteConfirm" || screen === "providerCreate" || screen === "providerBaseUrl" || screen === "providerModel" || screen === "providerApiKey") {
        return {
            inline_keyboard: [
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "providers")}],
            ],
        };
    }

    if (screen === "interfaceLanguage") {
        return {
            inline_keyboard: [
                ...getUserLanguageChoices().map(language => [{
                    text: selectedText(settings.interfaceLanguage === language, getInterfaceLanguageLabel(language)),
                    callback_data: callbackData(settings, "interfaceLanguage", language),
                }]),
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "main")}],
            ],
        };
    }

    if (screen === "responseLanguage") {
        return {
            inline_keyboard: [
                ...getUserLanguageChoices().map(language => [{
                    text: selectedText(settings.responseLanguage === language, getResponseLanguageLabel(language)),
                    callback_data: callbackData(settings, "responseLanguage", language),
                }]),
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "main")}],
            ],
        };
    }

    if (screen === "contextSize") {
        return {
            inline_keyboard: [
                ...settings.availableContextSizeChoices.map(choice => [{
                    text: selectedText(settings.contextSizeChoice === choice, getContextSizeLabel(choice)),
                    callback_data: callbackData(settings, "contextSize", String(choice)),
                }]),
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "main")}],
            ],
        };
    }

    if (screen === "voiceSettings") {
        return {
            inline_keyboard: [
                [{text: Environment.getUserSettingsFieldText(Environment.userSettingsVoiceModeButtonPrefix, getVoiceModeLabel(settings.voiceMode)), callback_data: callbackData(settings, "voiceMode")}],
                [{text: Environment.getUserSettingsFieldText("Voice messages", mediaBehaviorText(settings.voiceLikeMediaBehavior)), callback_data: callbackData(settings, "voiceMedia")}],
                [{text: Environment.getUserSettingsFieldText("Video messages", mediaBehaviorText(settings.videoMediaBehavior)), callback_data: callbackData(settings, "videoMedia")}],
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "main")}],
            ],
        };
    }

    if (screen === "voiceMode") {
        return {
            inline_keyboard: [
                ...settings.availableVoiceModes.map(mode => [{
                    text: selectedText(settings.voiceMode === mode, getVoiceModeLabel(mode)),
                    callback_data: callbackData(settings, "voiceMode", mode),
                }]),
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "voiceSettings")}],
            ],
        };
    }

    if (screen === "imageOutput") {
        return {
            inline_keyboard: [
                ...settings.availableImageOutputModes.map(mode => [{
                    text: selectedText(settings.imageOutputMode === mode, getImageOutputModeLabel(mode)),
                    callback_data: callbackData(settings, "imageOutput", mode),
                }]),
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "main")}],
            ],
        };
    }

    if (screen === "chatOnly") {
        return {
            inline_keyboard: [
                [{text: selectedText(!settings.chatOnlyMode, boolChoiceText(true)), callback_data: callbackData(settings, "chatOnly", "0")}],
                [{text: selectedText(settings.chatOnlyMode, boolChoiceText(false)), callback_data: callbackData(settings, "chatOnly", "1")}],
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "main")}],
            ],
        };
    }

    if (screen === "voiceMedia" || screen === "ignoreVoice") {
        return renderMediaBehaviorKeyboard(settings, "voiceMedia", settings.voiceLikeMediaBehavior);
    }

    if (screen === "videoMedia" || screen === "ignoreVideo") {
        return renderMediaBehaviorKeyboard(settings, "videoMedia", settings.videoMediaBehavior);
    }

    return {
        inline_keyboard: [
            [{
                text: Environment.getUserSettingsFieldText(Environment.userSettingsAiProviderButtonPrefix, currentProviderText(settings)),
                callback_data: callbackData(settings, "provider")
            }],
            ...(settings.tier === "creator" || settings.tier === "admin" ? [[{
                text: "AI providers",
                callback_data: callbackData(settings, "providers")
            }]] : []),
            [{
                text: Environment.getUserSettingsFieldText(Environment.userSettingsInterfaceLanguageButtonPrefix, getInterfaceLanguageLabel(settings.interfaceLanguage)),
                callback_data: callbackData(settings, "interfaceLanguage")
            }],
            [{
                text: Environment.getUserSettingsFieldText(Environment.userSettingsResponseLanguageButtonPrefix, getResponseLanguageLabel(settings.responseLanguage)),
                callback_data: callbackData(settings, "responseLanguage")
            }],
            [{
                text: Environment.getUserSettingsFieldText(Environment.userSettingsContextSizeButtonPrefix, getContextSizeLabel(settings.contextSizeChoice)),
                callback_data: callbackData(settings, "contextSize")
            }],
            // [{
            //     text: Environment.getUserSettingsFieldText(Environment.userSettingsVoiceModeButtonPrefix, getVoiceModeLabel(settings.voiceMode)),
            //     callback_data: callbackData(settings, "voiceMode")
            // }],
            [{
                text: Environment.getUserSettingsFieldText(Environment.userSettingsVoiceCategoryLabel, Environment.userSettingsVoiceSettingsLabel),
                callback_data: callbackData(settings, "voiceSettings")
            }],
            [{
                text: Environment.getUserSettingsFieldText(Environment.userSettingsImageOutputButtonPrefix, getImageOutputModeLabel(settings.imageOutputMode)),
                callback_data: callbackData(settings, "imageOutput")
            }],
            [{
                text: Environment.getUserSettingsFieldText("Agentic mode", boolValueText(!settings.chatOnlyMode)),
                callback_data: callbackData(settings, "chatOnly")
            }],
            [{
                text: Environment.userSettingsCloseButtonText,
                callback_data: callbackData(settings, "close")
            }],
        ],
    };
}

export function parseUserSettingsCallbackData(data: string | undefined): {
    userId: number;
    screen: UserSettingsScreen;
    value?: string;
    providerInstanceChoice?: UserAiProviderInstanceChoice;
    interfaceLanguage?: UserInterfaceLanguage;
    responseLanguage?: UserAiResponseLanguage;
    contextSizeChoice?: UserAiContextSizeChoice | string;
    voiceMode?: UserAiVoiceMode;
    imageOutputMode?: UserAiImageOutputMode;
    chatOnly?: string;
    ignoreVoice?: string;
    ignoreVideo?: string;
    voiceMediaBehavior?: UserAiMediaBehavior;
    videoMediaBehavior?: UserAiMediaBehavior;
} | null {
    if (!data?.startsWith(USER_SETTINGS_CALLBACK_PREFIX)) return null;

    const [, userIdValue, screenValue, value] = data.split(" ");
    const userId = Number(userIdValue);
    const screen = normalizeUserSettingsScreen(screenValue);

    if (!Number.isSafeInteger(userId)) {
        return null;
    }

    if (!screen) {
        return null;
    }

    return {
        userId,
        screen,
        value,
        providerInstanceChoice: screen === "provider" ? (value === DEFAULT_AI_PROVIDER_CHOICE ? DEFAULT_AI_PROVIDER_CHOICE : Number(value)) as UserAiProviderInstanceChoice | undefined : undefined,
        interfaceLanguage: screen === "interfaceLanguage" ? value as UserInterfaceLanguage | undefined : undefined,
        responseLanguage: screen === "responseLanguage" ? value as UserAiResponseLanguage | undefined : undefined,
        contextSizeChoice: screen === "contextSize" ? value as UserAiContextSizeChoice | string | undefined : undefined,
        voiceMode: screen === "voiceMode" ? value as UserAiVoiceMode | undefined : undefined,
        imageOutputMode: screen === "imageOutput" ? value as UserAiImageOutputMode | undefined : undefined,
        chatOnly: screen === "chatOnly" ? value : undefined,
        ignoreVoice: screen === "ignoreVoice" ? value : undefined,
        ignoreVideo: screen === "ignoreVideo" ? value : undefined,
        voiceMediaBehavior: screen === "voiceMedia" ? value as UserAiMediaBehavior | undefined : undefined,
        videoMediaBehavior: screen === "videoMedia" ? value as UserAiMediaBehavior | undefined : undefined,
    };
}

function boolChoiceText(value: boolean): string {
    return value ? "On" : "Off";
}
