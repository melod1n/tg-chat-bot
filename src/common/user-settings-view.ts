import type {InlineKeyboardMarkup} from "typescript-telegram-bot-api";
import {Environment} from "./environment";
import {DEFAULT_AI_PROVIDER_CHOICE, getContextSizeLabel, getInterfaceLanguageLabel, getMediaBehaviorLabel, getProviderChoiceLabel, getResponseLanguageLabel, getImageOutputModeLabel, getVoiceModeLabel, getUserAiMediaBehaviorChoices, getUserLanguageChoices} from "./user-ai-settings";
import type {EffectiveUserAiSettings, UserAiContextSizeChoice, UserAiImageOutputMode, UserAiMediaBehavior, UserAiProviderChoice, UserAiResponseLanguage, UserAiVoiceMode, UserInterfaceLanguage} from "./user-ai-settings";

export const USER_SETTINGS_CALLBACK_PREFIX = "/settings";

export type UserSettingsScreen = "main" | "provider" | "interfaceLanguage" | "responseLanguage" | "contextSize" | "voiceSettings" | "voiceMode" | "voiceMedia" | "videoMedia" | "ignoreVoice" | "ignoreVideo" | "imageOutput" | "chatOnly" | "close";

function tierLabel(tier: EffectiveUserAiSettings["tier"]): string {
    const labels: Record<EffectiveUserAiSettings["tier"], string> = {
        creator: Environment.userSettingsCreatorTierText,
        admin: Environment.userSettingsAdminTierText,
        user: Environment.userSettingsUserTierText,
    };

    return labels[tier];
}

function callbackData(settings: EffectiveUserAiSettings, screen: UserSettingsScreen, value?: string): string {
    return [USER_SETTINGS_CALLBACK_PREFIX, String(settings.userId), screen, value].filter(Boolean).join(" ");
}

function selectedText(selected: boolean, text: string): string {
    return selected ? Environment.getUserSettingsSelectedText(text) : text;
}

function currentProviderText(settings: EffectiveUserAiSettings): string {
    if (settings.providerChoice !== DEFAULT_AI_PROVIDER_CHOICE) {
        return getProviderChoiceLabel(settings.providerChoice);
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
    if (screen === "provider") {
        return {
            inline_keyboard: [
                ...settings.availableProviderChoices.map(choice => {
                    const text = choice === DEFAULT_AI_PROVIDER_CHOICE
                        ? currentProviderText({...settings, providerChoice: DEFAULT_AI_PROVIDER_CHOICE})
                        : getProviderChoiceLabel(choice);

                    return [{
                        text: selectedText(settings.providerChoice === choice, text),
                        callback_data: callbackData(settings, "provider", choice),
                    }];
                }),
                [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(settings, "main")}],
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
            [{
                text: Environment.getUserSettingsFieldText(Environment.userSettingsVoiceModeButtonPrefix, getVoiceModeLabel(settings.voiceMode)),
                callback_data: callbackData(settings, "voiceMode")
            }],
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
    providerChoice?: UserAiProviderChoice;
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
        providerChoice: screen === "provider" ? value as UserAiProviderChoice | undefined : undefined,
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
