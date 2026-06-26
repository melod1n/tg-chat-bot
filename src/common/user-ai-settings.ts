import {Environment} from "./environment.js";
import {UserStore} from "./user-store.js";
import {AiProvider, aiProviderDisplayName} from "../model/ai-provider.js";
import type {StoredUser} from "../model/stored-user.js";
import type {StoredAiProviderInstance} from "../model/stored-ai-provider-instance.js";
import {DatabaseManager} from "../db/database-manager.js";
import {resolveAiRuntimeTarget} from "../ai/ai-runtime-target.js";
import type {AiProviderInstanceRuntimeConfig} from "../ai/ai-runtime-target.js";
import type {AiProviderInstanceTarget} from "../ai/ai-runtime-target.js";
import {DEFAULT_LANGUAGE_CHOICE, Localization} from "./localization.js";
import type {LanguageChoice} from "./localization.js";

export const DEFAULT_AI_PROVIDER_CHOICE = "DEFAULT";
export const DEFAULT_AI_CONTEXT_SIZE_CHOICE = "DEFAULT";
export const AI_CONTEXT_SIZE_MAX_CHOICE = "MAX";
export const USER_AI_CONTEXT_SIZE_PRESETS = [1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144] as const;
export const MIN_USER_AI_CONTEXT_SIZE = 1024;
export const MAX_USER_AI_CONTEXT_SIZE = 1_000_000;
export const AI_VOICE_MODE_EXECUTE = "execute";
export const AI_VOICE_MODE_TRANSCRIPT = "transcript";
export const AI_IMAGE_OUTPUT_MODE_PHOTO = "photo";
export const AI_IMAGE_OUTPUT_MODE_DOCUMENT = "document";
export const AI_VOICE_REPLY_MODE_NEVER = "never";
export const AI_VOICE_REPLY_MODE_SOMETIMES = "sometimes";
export const AI_VOICE_REPLY_MODE_AI = "ai";
export const AI_VOICE_REPLY_MODE_ALWAYS = "always";
export const AI_MEDIA_BEHAVIOR_IGNORE = "ignore";
export const AI_MEDIA_BEHAVIOR_PRIVATE_REPLY = "private_reply";
export const AI_MEDIA_BEHAVIOR_PRIVATE_ANY = "private_any";
export const AI_MEDIA_BEHAVIOR_CHAT_REPLY = "chat_reply";
export const AI_MEDIA_BEHAVIOR_CHAT_ANY = "chat_any";
export type UserAiProviderChoice = AiProvider | typeof DEFAULT_AI_PROVIDER_CHOICE;
export type UserAiProviderInstanceChoice = number | typeof DEFAULT_AI_PROVIDER_CHOICE;
export type UserAiContextSizeChoice = number | typeof DEFAULT_AI_CONTEXT_SIZE_CHOICE | typeof AI_CONTEXT_SIZE_MAX_CHOICE;
export type UserAiVoiceMode = typeof AI_VOICE_MODE_EXECUTE | typeof AI_VOICE_MODE_TRANSCRIPT;
export type UserAiImageOutputMode = typeof AI_IMAGE_OUTPUT_MODE_PHOTO | typeof AI_IMAGE_OUTPUT_MODE_DOCUMENT;
export type UserAiVoiceReplyMode = typeof AI_VOICE_REPLY_MODE_NEVER | typeof AI_VOICE_REPLY_MODE_SOMETIMES | typeof AI_VOICE_REPLY_MODE_AI | typeof AI_VOICE_REPLY_MODE_ALWAYS;
export type UserAiMediaBehavior = typeof AI_MEDIA_BEHAVIOR_IGNORE | typeof AI_MEDIA_BEHAVIOR_PRIVATE_REPLY | typeof AI_MEDIA_BEHAVIOR_PRIVATE_ANY | typeof AI_MEDIA_BEHAVIOR_CHAT_REPLY | typeof AI_MEDIA_BEHAVIOR_CHAT_ANY;
export type UserInterfaceLanguage = LanguageChoice;
export type UserAiResponseLanguage = LanguageChoice;
export type UserTier = "creator" | "admin" | "user";

export type EffectiveUserAiSettings = {
    userId: number;
    tier: UserTier;
    providerChoice: UserAiProviderChoice;
    providerInstanceChoice: UserAiProviderInstanceChoice;
    effectiveProvider: AiProvider;
    effectiveProviderInstanceId?: number;
    interfaceLanguage: UserInterfaceLanguage;
    responseLanguage: UserAiResponseLanguage;
    contextSizeChoice: UserAiContextSizeChoice;
    contextSize?: number;
    voiceMode: UserAiVoiceMode;
    imageOutputMode: UserAiImageOutputMode;
    chatOnlyMode: boolean;
    ignoreVoiceMessages: boolean;
    ignoreVideoMessages: boolean;
    voiceLikeMediaBehavior?: UserAiMediaBehavior;
    videoMediaBehavior?: UserAiMediaBehavior;
    availableProviderInstances: StoredAiProviderInstance[];
    availableProviderChoices: UserAiProviderChoice[];
    availableProviderInstanceChoices: UserAiProviderInstanceChoice[];
    availableContextSizeChoices: UserAiContextSizeChoice[];
    availableVoiceModes: UserAiVoiceMode[];
    availableImageOutputModes: UserAiImageOutputMode[];
};

const CREATOR_PROVIDERS: readonly AiProvider[] = [
    AiProvider.OLLAMA,
    AiProvider.MISTRAL,
    AiProvider.OPENAI,
    AiProvider.OPENAI_COMPATIBLE,
];

const ADMIN_PROVIDERS: readonly AiProvider[] = [
    AiProvider.MISTRAL,
    AiProvider.OPENAI,
    AiProvider.OPENAI_COMPATIBLE,
];

const USER_PROVIDERS: readonly AiProvider[] = [
    AiProvider.MISTRAL,
    AiProvider.OLLAMA,
    AiProvider.OPENAI,
    AiProvider.OPENAI_COMPATIBLE,
];

export const DEFAULT_INTERFACE_LANGUAGE: UserInterfaceLanguage = DEFAULT_LANGUAGE_CHOICE;
export const DEFAULT_AI_RESPONSE_LANGUAGE: UserAiResponseLanguage = DEFAULT_LANGUAGE_CHOICE;
export const DEFAULT_AI_VOICE_MODE: UserAiVoiceMode = AI_VOICE_MODE_EXECUTE;
export const DEFAULT_AI_IMAGE_OUTPUT_MODE: UserAiImageOutputMode = AI_IMAGE_OUTPUT_MODE_PHOTO;
export const DEFAULT_AI_VOICE_REPLY_MODE: UserAiVoiceReplyMode = AI_VOICE_REPLY_MODE_NEVER;
export const DEFAULT_AI_VOICE_REACTION_MODE = "everywhere";
export const DEFAULT_AI_VOICE_SPEED_MODE = "normal";

export function getUserAiMediaBehaviorChoices(): UserAiMediaBehavior[] {
    return [
        AI_MEDIA_BEHAVIOR_IGNORE,
        AI_MEDIA_BEHAVIOR_PRIVATE_REPLY,
        AI_MEDIA_BEHAVIOR_PRIVATE_ANY,
        AI_MEDIA_BEHAVIOR_CHAT_REPLY,
        AI_MEDIA_BEHAVIOR_CHAT_ANY,
    ];
}

export function getUserLanguageChoices(): string[] {
    return Localization.languageChoices();
}

export function getUserAiContextSizeChoices(): UserAiContextSizeChoice[] {
    return [DEFAULT_AI_CONTEXT_SIZE_CHOICE, ...USER_AI_CONTEXT_SIZE_PRESETS, AI_CONTEXT_SIZE_MAX_CHOICE];
}

export function getUserAiVoiceModes(): UserAiVoiceMode[] {
    return [AI_VOICE_MODE_EXECUTE, AI_VOICE_MODE_TRANSCRIPT];
}

export function getUserAiImageOutputModes(): UserAiImageOutputMode[] {
    return [AI_IMAGE_OUTPUT_MODE_PHOTO, AI_IMAGE_OUTPUT_MODE_DOCUMENT];
}

export function getUserTier(userId: number): UserTier {
    if (userId === Environment.CREATOR_ID) return "creator";
    if (Environment.ADMIN_IDS.has(userId)) return "admin";
    return "user";
}

function allowedProvidersForTier(tier: UserTier): readonly AiProvider[] {
    switch (tier) {
        case "creator":
            return CREATOR_PROVIDERS;
        case "admin":
            return ADMIN_PROVIDERS;
        case "user":
            return USER_PROVIDERS;
    }
}

function buildProviderInstanceRuntimeConfig(targets: AiProviderInstanceTarget[] | undefined): AiProviderInstanceRuntimeConfig | undefined {
    if (!targets || targets.length === 0) return undefined;

    const runtimeTargets: AiProviderInstanceRuntimeConfig["targets"] = {};
    for (const target of targets) {
        const purpose = target.purpose as keyof NonNullable<AiProviderInstanceRuntimeConfig["targets"]>;
        runtimeTargets[purpose] = {
            model: target.model ?? undefined,
            baseUrl: target.baseUrl ?? undefined,
            apiKey: target.apiKey ?? undefined,
            systemPromptAdditions: target.systemPromptAdditions ?? undefined,
        };
    }
    return {targets: runtimeTargets};
}

function providerInstanceRuntimeConfig(instance: StoredAiProviderInstance): AiProviderInstanceRuntimeConfig | undefined {
    return buildProviderInstanceRuntimeConfig(instance.targets);
}

function providerInstanceDisplayText(instance: StoredAiProviderInstance): string {
    const status = instance.enabled ? "" : " (disabled)";
    return `${instance.displayName} · ${aiProviderDisplayName(instance.providerType)} · #${instance.id}${status}`;
}

function providerInstanceChoiceLabel(instance: StoredAiProviderInstance): string {
    return providerInstanceDisplayText(instance);
}

function providerInstanceChoiceFromId(id: number): UserAiProviderInstanceChoice {
    return id;
}

function providerInstancesForTier(instances: StoredAiProviderInstance[], tier: UserTier): StoredAiProviderInstance[] {
    const allowedProviders = new Set(allowedProvidersForTier(tier));
    return instances.filter(instance => instance.enabled && allowedProviders.has(instance.providerType) && (instance.tiers.includes(tier) || (tier === "user" && (instance.providerType === AiProvider.OPENAI || instance.providerType === AiProvider.OPENAI_COMPATIBLE))));
}

function defaultProviderInstanceForTier(instances: StoredAiProviderInstance[], tier: UserTier, provider?: AiProvider): StoredAiProviderInstance | null {
    const filtered = providerInstancesForTier(instances, tier).filter(instance => !provider || instance.providerType === provider);
    return filtered.find(instance => instance.isDefault) ?? filtered[0] ?? null;
}

function normalizeProviderInstanceChoice(value: string | number | undefined | null): UserAiProviderInstanceChoice | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    if (value === DEFAULT_AI_PROVIDER_CHOICE) return DEFAULT_AI_PROVIDER_CHOICE;
    const numeric = typeof value === "number" ? value : Number(value);
    return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : undefined;
}

async function getAllProviderInstances(): Promise<StoredAiProviderInstance[]> {
    return DatabaseManager.getAllAiProviderInstances();
}

async function getAvailableProviderInstances(userId: number): Promise<StoredAiProviderInstance[]> {
    const tier = getUserTier(userId);
    const instances = await getAllProviderInstances();
    return providerInstancesForTier(instances, tier);
}

export async function getAvailableAiProviderInstanceChoices(userId: number): Promise<UserAiProviderInstanceChoice[]> {
    const instances = await getAvailableProviderInstances(userId);
    return [DEFAULT_AI_PROVIDER_CHOICE, ...instances.map(instance => providerInstanceChoiceFromId(instance.id))];
}

export function isAiProviderConfigured(provider: AiProvider): boolean {
    const target = resolveAiRuntimeTarget(provider, "chat");

    switch (provider) {
        case AiProvider.OLLAMA:
            return !!target.baseUrl && !!target.model;
        case AiProvider.MISTRAL:
            return !!target.apiKey && !!target.model;
        case AiProvider.OPENAI:
        case AiProvider.OPENAI_COMPATIBLE:
            return !!target.apiKey && !!target.model;
    }
}

export function getAvailableAiProviderChoices(userId: number): UserAiProviderChoice[] {
    const tier = getUserTier(userId);
    const providers = allowedProvidersForTier(tier).filter(isAiProviderConfigured);
    return [DEFAULT_AI_PROVIDER_CHOICE, ...providers];
}

export function normalizeAiProviderChoice(value: string | undefined | null): UserAiProviderChoice | undefined {
    if (!value) return undefined;
    if (value === DEFAULT_AI_PROVIDER_CHOICE) return DEFAULT_AI_PROVIDER_CHOICE;

    const providers = Object.values(AiProvider) as string[];
    return providers.includes(value) ? value as AiProvider : undefined;
}

export function normalizeAiContextSizeChoice(value: string | number | undefined | null): UserAiContextSizeChoice | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    let numericValue: number;

    if (typeof value === "string") {
        const normalized = value.trim();
        const lower = normalized.toLowerCase();
        if (normalized === DEFAULT_AI_CONTEXT_SIZE_CHOICE || lower === "default" || lower === "auto") {
            return DEFAULT_AI_CONTEXT_SIZE_CHOICE;
        }

        if (normalized === AI_CONTEXT_SIZE_MAX_CHOICE || lower === "max") {
            return AI_CONTEXT_SIZE_MAX_CHOICE;
        }

        numericValue = Number(normalized);
    } else {
        numericValue = value;
    }

    if (numericValue === -1) {
        return AI_CONTEXT_SIZE_MAX_CHOICE;
    }

    if (!Number.isSafeInteger(numericValue) || numericValue < MIN_USER_AI_CONTEXT_SIZE || numericValue > MAX_USER_AI_CONTEXT_SIZE) {
        return undefined;
    }

    return numericValue;
}

export function normalizeAiVoiceMode(value: string | undefined | null): UserAiVoiceMode | undefined {
    if (!value) return undefined;

    switch (value.trim().toLowerCase()) {
        case AI_VOICE_MODE_EXECUTE:
        case "command":
        case "commands":
        case "ai":
            return AI_VOICE_MODE_EXECUTE;
        case AI_VOICE_MODE_TRANSCRIPT:
        case "transcribe":
        case "transcription":
        case "text":
            return AI_VOICE_MODE_TRANSCRIPT;
        default:
            return undefined;
    }
}

export function normalizeAiImageOutputMode(value: string | undefined | null): UserAiImageOutputMode | undefined {
    if (!value) return undefined;

    switch (value.trim().toLowerCase()) {
        case AI_IMAGE_OUTPUT_MODE_PHOTO:
        case "photo":
        case "photos":
        case "image":
        case "images":
            return AI_IMAGE_OUTPUT_MODE_PHOTO;
        case AI_IMAGE_OUTPUT_MODE_DOCUMENT:
        case "doc":
        case "docs":
        case "file":
        case "files":
            return AI_IMAGE_OUTPUT_MODE_DOCUMENT;
        default:
            return undefined;
    }
}

export function normalizeAiVoiceReplyMode(value: string | undefined | null): UserAiVoiceReplyMode | undefined {
    if (!value) return undefined;

    switch (value.trim().toLowerCase()) {
        case AI_VOICE_REPLY_MODE_NEVER:
        case "off":
        case "no":
            return AI_VOICE_REPLY_MODE_NEVER;
        case AI_VOICE_REPLY_MODE_SOMETIMES:
        case "voice":
        case "voices":
        case "voice messages":
            return AI_VOICE_REPLY_MODE_SOMETIMES;
        case AI_VOICE_REPLY_MODE_AI:
        case "auto":
            return AI_VOICE_REPLY_MODE_AI;
        case AI_VOICE_REPLY_MODE_ALWAYS:
        case "on":
        case "yes":
            return AI_VOICE_REPLY_MODE_ALWAYS;
        default:
            return undefined;
    }
}

export function normalizeAiMediaBehavior(value: string | undefined | null): UserAiMediaBehavior | undefined {
    if (!value) return undefined;

    switch (value.trim().toLowerCase()) {
        case AI_MEDIA_BEHAVIOR_IGNORE:
            return AI_MEDIA_BEHAVIOR_IGNORE;
        case AI_MEDIA_BEHAVIOR_PRIVATE_REPLY:
            return AI_MEDIA_BEHAVIOR_PRIVATE_REPLY;
        case AI_MEDIA_BEHAVIOR_PRIVATE_ANY:
            return AI_MEDIA_BEHAVIOR_PRIVATE_ANY;
        case AI_MEDIA_BEHAVIOR_CHAT_REPLY:
            return AI_MEDIA_BEHAVIOR_CHAT_REPLY;
        case AI_MEDIA_BEHAVIOR_CHAT_ANY:
            return AI_MEDIA_BEHAVIOR_CHAT_ANY;
        default:
            return undefined;
    }
}

export function normalizeUserLanguageChoice(value: string | undefined | null): UserInterfaceLanguage | undefined {
    if (!value) return undefined;
    if (value === DEFAULT_LANGUAGE_CHOICE) return DEFAULT_LANGUAGE_CHOICE;

    const normalized = Localization.normalizeLocale(value);
    return normalized && Localization.isKnownLanguageChoice(normalized)
        ? normalized
        : undefined;
}

export function normalizeInterfaceLanguage(value: string | undefined | null): UserInterfaceLanguage | undefined {
    return normalizeUserLanguageChoice(value);
}

export function normalizeAiResponseLanguage(value: string | undefined | null): UserAiResponseLanguage | undefined {
    return normalizeUserLanguageChoice(value);
}

export function getProviderChoiceLabel(choice: UserAiProviderChoice): string {
    if (choice === DEFAULT_AI_PROVIDER_CHOICE) {
        return Localization.text("providerChoice.default", {}, "Default");
    }

    return aiProviderDisplayName(choice);
}

export function getResponseLanguageLabel(language: UserAiResponseLanguage): string {
    return Localization.languageLabel(language);
}

export function getContextSizeLabel(choice: UserAiContextSizeChoice): string {
    if (choice === DEFAULT_AI_CONTEXT_SIZE_CHOICE) {
        return Environment.userSettingsContextSizeDefaultText;
    }

    if (choice === AI_CONTEXT_SIZE_MAX_CHOICE) {
        return Environment.userSettingsContextSizeMaxText;
    }

    return Environment.getUserSettingsContextSizeText(choice);
}

export function getVoiceModeLabel(mode: UserAiVoiceMode): string {
    switch (mode) {
        case AI_VOICE_MODE_EXECUTE:
            return Environment.userSettingsVoiceModeExecuteText;
        case AI_VOICE_MODE_TRANSCRIPT:
            return Environment.userSettingsVoiceModeTranscriptText;
    }
}

export function getImageOutputModeLabel(mode: UserAiImageOutputMode): string {
    switch (mode) {
        case AI_IMAGE_OUTPUT_MODE_PHOTO:
            return Environment.userSettingsImageOutputPhotoText;
        case AI_IMAGE_OUTPUT_MODE_DOCUMENT:
            return Environment.userSettingsImageOutputDocumentText;
    }
}

function boolChoiceLabel(value: boolean): string {
    return value ? "On" : "Off";
}

export function getChatOnlyModeLabel(value: boolean): string {
    return boolChoiceLabel(value);
}

export function getIgnoreVoiceMessagesLabel(value: boolean): string {
    return boolChoiceLabel(value);
}

export function getIgnoreVideoMessagesLabel(value: boolean): string {
    return boolChoiceLabel(value);
}

export function getMediaBehaviorLabel(value: UserAiMediaBehavior): string {
    switch (value) {
        case AI_MEDIA_BEHAVIOR_IGNORE:
            return "Ignore";
        case AI_MEDIA_BEHAVIOR_PRIVATE_REPLY:
            return "Private chat only / Reply only";
        case AI_MEDIA_BEHAVIOR_PRIVATE_ANY:
            return "Private chat only / Any message";
        case AI_MEDIA_BEHAVIOR_CHAT_REPLY:
            return "Everywhere / Reply only";
        case AI_MEDIA_BEHAVIOR_CHAT_ANY:
            return "Everywhere / Any message";
    }
}

export function getInterfaceLanguageLabel(language: UserInterfaceLanguage): string {
    return Localization.languageLabel(language);
}

export function getResponseLanguageInstruction(language: UserAiResponseLanguage): string {
    const instructions = [
        "Language:"
    ];

    if (language === DEFAULT_LANGUAGE_CHOICE) {
        instructions.push("Always answer in the language of the user’s latest message unless explicitly asked otherwise.");
    } else {
        instructions.push(`Always answer to the user in ${Localization.languageInstructionName(language)}. If the user specifically requests another language, comply with that request.`);
    }

    return instructions.join("\n");
}

function shouldUpdateInterfaceLanguage(user: StoredUser | null, language: UserInterfaceLanguage): boolean {
    return !!user?.interfaceLanguage && user.interfaceLanguage !== language;
}

function shouldUpdateProvider(user: StoredUser | null, choice: UserAiProviderChoice): boolean {
    return choice !== DEFAULT_AI_PROVIDER_CHOICE && user?.aiProvider !== choice;
}

function shouldUpdateProviderInstance(user: StoredUser | null, choice: UserAiProviderInstanceChoice): boolean {
    if (!user) return false;
    const current = user.aiProviderInstanceId ?? undefined;
    const next = choice === DEFAULT_AI_PROVIDER_CHOICE ? undefined : choice;
    return current !== next;
}

function shouldUpdateLanguage(user: StoredUser | null, language: UserAiResponseLanguage): boolean {
    return !!user?.aiResponseLanguage && user.aiResponseLanguage !== language;
}

function shouldUpdateContextSize(user: StoredUser | null, choice: UserAiContextSizeChoice): boolean {
    if (!user) return false;
    if (choice === DEFAULT_AI_CONTEXT_SIZE_CHOICE && user.aiContextSize === undefined) return false;
    return normalizeAiContextSizeChoice(user.aiContextSize) !== choice;
}

function shouldUpdateVoiceMode(user: StoredUser | null, mode: UserAiVoiceMode): boolean {
    return !!user?.aiVoiceMode && user.aiVoiceMode !== mode;
}

function shouldUpdateImageOutputMode(user: StoredUser | null, mode: UserAiImageOutputMode): boolean {
    return !!user?.aiImageOutputMode && user.aiImageOutputMode !== mode;
}

function shouldUpdateChatOnlyMode(user: StoredUser | null, value: boolean): boolean {
    return user?.aiChatOnlyMode !== undefined && user.aiChatOnlyMode !== value;
}

function shouldUpdateVoiceLikeMediaBehavior(user: StoredUser | null, value: UserAiMediaBehavior): boolean {
    return resolveStoredMediaBehavior(user?.aiVoiceLikeMediaBehavior, user?.aiIgnoreVoiceMessages) !== value;
}

function shouldUpdateVideoMediaBehavior(user: StoredUser | null, value: UserAiMediaBehavior): boolean {
    return resolveStoredMediaBehavior(user?.aiVideoMediaBehavior, user?.aiIgnoreVideoMessages) !== value;
}

function shouldUpdateIgnoreVoiceMessages(user: StoredUser | null, value: boolean): boolean {
    const current = user?.aiIgnoreVoiceMessages;
    const behavior = resolveStoredMediaBehavior(user?.aiVoiceLikeMediaBehavior, current);
    return current !== value || (behavior === AI_MEDIA_BEHAVIOR_IGNORE) !== value;
}

function shouldUpdateIgnoreVideoMessages(user: StoredUser | null, value: boolean): boolean {
    const current = user?.aiIgnoreVideoMessages;
    const behavior = resolveStoredMediaBehavior(user?.aiVideoMediaBehavior, current);
    return current !== value || (behavior === AI_MEDIA_BEHAVIOR_IGNORE) !== value;
}

function resolveStoredMediaBehavior(value: string | undefined, legacyIgnore: boolean | undefined): UserAiMediaBehavior | undefined {
    const normalized = normalizeAiMediaBehavior(value);
    if (normalized) return normalized;
    if (value !== undefined) return undefined;
    if (legacyIgnore !== undefined) {
        return legacyIgnore ? AI_MEDIA_BEHAVIOR_IGNORE : AI_MEDIA_BEHAVIOR_CHAT_ANY;
    }
    return AI_MEDIA_BEHAVIOR_IGNORE;
}

function contextSizeChoiceToStored(choice: UserAiContextSizeChoice): number | undefined {
    return choice === DEFAULT_AI_CONTEXT_SIZE_CHOICE ? undefined : choice === AI_CONTEXT_SIZE_MAX_CHOICE ? -1 : choice;
}

export async function ensureValidUserAiSettings(userId: number): Promise<EffectiveUserAiSettings> {
    const user = await UserStore.get(userId);
    const tier = getUserTier(userId);
    const allInstances = await getAllProviderInstances();
    const availableInstances = providerInstancesForTier(allInstances, tier);
    const availableProviderInstanceChoices: UserAiProviderInstanceChoice[] = [DEFAULT_AI_PROVIDER_CHOICE, ...availableInstances.map(instance => providerInstanceChoiceFromId(instance.id))];
    const availableProviderChoices: UserAiProviderChoice[] = [DEFAULT_AI_PROVIDER_CHOICE, ...Array.from(new Set(availableInstances.map(instance => instance.providerType))) as AiProvider[]];
    let availableContextSizeChoices = getUserAiContextSizeChoices();
    const availableVoiceModes = getUserAiVoiceModes();
    const legacyProviderChoice = normalizeAiProviderChoice(user?.aiProvider) ?? DEFAULT_AI_PROVIDER_CHOICE;
    const requestedProviderInstanceChoice = normalizeProviderInstanceChoice(user?.aiProviderInstanceId ?? null) ?? DEFAULT_AI_PROVIDER_CHOICE;
    const requestedProviderInstance = requestedProviderInstanceChoice === DEFAULT_AI_PROVIDER_CHOICE
        ? null
        : availableInstances.find(instance => instance.id === requestedProviderInstanceChoice) ?? null;
    const legacyProviderInstance = legacyProviderChoice === DEFAULT_AI_PROVIDER_CHOICE
        ? null
        : defaultProviderInstanceForTier(allInstances, tier, legacyProviderChoice) ?? null;
    const selectedProviderInstance = requestedProviderInstance ?? legacyProviderInstance ?? defaultProviderInstanceForTier(allInstances, tier) ?? null;
    let providerInstanceChoice = selectedProviderInstance ? providerInstanceChoiceFromId(selectedProviderInstance.id) : DEFAULT_AI_PROVIDER_CHOICE;
    let providerChoice = selectedProviderInstance?.providerType ?? legacyProviderChoice;
    let interfaceLanguage = normalizeInterfaceLanguage(user?.interfaceLanguage) ?? DEFAULT_INTERFACE_LANGUAGE;
    let responseLanguage = normalizeAiResponseLanguage(user?.aiResponseLanguage) ?? DEFAULT_AI_RESPONSE_LANGUAGE;
    let contextSizeChoice = normalizeAiContextSizeChoice(user?.aiContextSize) ?? DEFAULT_AI_CONTEXT_SIZE_CHOICE;
    let voiceMode = normalizeAiVoiceMode(user?.aiVoiceMode) ?? DEFAULT_AI_VOICE_MODE;
    let imageOutputMode = normalizeAiImageOutputMode(user?.aiImageOutputMode) ?? DEFAULT_AI_IMAGE_OUTPUT_MODE;
    let chatOnlyMode = user?.aiChatOnlyMode ?? false;
    const voiceLikeMediaBehavior = resolveStoredMediaBehavior(user?.aiVoiceLikeMediaBehavior, user?.aiIgnoreVoiceMessages) ?? AI_MEDIA_BEHAVIOR_IGNORE;
    const videoMediaBehavior = resolveStoredMediaBehavior(user?.aiVideoMediaBehavior, user?.aiIgnoreVideoMessages) ?? AI_MEDIA_BEHAVIOR_IGNORE;
    const ignoreVoiceMessages = voiceLikeMediaBehavior === AI_MEDIA_BEHAVIOR_IGNORE;
    const ignoreVideoMessages = videoMediaBehavior === AI_MEDIA_BEHAVIOR_IGNORE;

    if (!availableProviderChoices.includes(providerChoice)) {
        providerChoice = availableProviderChoices[1] ?? DEFAULT_AI_PROVIDER_CHOICE;
    }

    if (!availableProviderInstanceChoices.includes(providerInstanceChoice)) {
        providerInstanceChoice = availableProviderInstanceChoices[1] ?? DEFAULT_AI_PROVIDER_CHOICE;
    }

    if (!Localization.isKnownLanguageChoice(interfaceLanguage)) {
        interfaceLanguage = DEFAULT_INTERFACE_LANGUAGE;
    }

    if (!Localization.isKnownLanguageChoice(responseLanguage)) {
        responseLanguage = DEFAULT_AI_RESPONSE_LANGUAGE;
    }

    if (contextSizeChoice !== DEFAULT_AI_CONTEXT_SIZE_CHOICE && !normalizeAiContextSizeChoice(contextSizeChoice)) {
        contextSizeChoice = DEFAULT_AI_CONTEXT_SIZE_CHOICE;
    }

    if (!availableContextSizeChoices.includes(contextSizeChoice)) {
        availableContextSizeChoices = [
            DEFAULT_AI_CONTEXT_SIZE_CHOICE,
            ...[
                ...availableContextSizeChoices.filter(choice => choice !== DEFAULT_AI_CONTEXT_SIZE_CHOICE),
                contextSizeChoice,
            ].sort((a, b) => Number(a) - Number(b)),
        ];
    }

    if (!availableVoiceModes.includes(voiceMode)) {
        voiceMode = DEFAULT_AI_VOICE_MODE;
    }

    if (!getUserAiImageOutputModes().includes(imageOutputMode)) {
        imageOutputMode = DEFAULT_AI_IMAGE_OUTPUT_MODE;
    }

    if (
        shouldUpdateProvider(user, providerChoice)
        || shouldUpdateProviderInstance(user, providerInstanceChoice)
        || shouldUpdateInterfaceLanguage(user, interfaceLanguage)
        || shouldUpdateLanguage(user, responseLanguage)
        || shouldUpdateContextSize(user, contextSizeChoice)
        || shouldUpdateVoiceMode(user, voiceMode)
        || shouldUpdateImageOutputMode(user, imageOutputMode)
        || shouldUpdateChatOnlyMode(user, chatOnlyMode)
        || shouldUpdateVoiceLikeMediaBehavior(user, voiceLikeMediaBehavior)
        || shouldUpdateVideoMediaBehavior(user, videoMediaBehavior)
        || shouldUpdateIgnoreVoiceMessages(user, ignoreVoiceMessages)
        || shouldUpdateIgnoreVideoMessages(user, ignoreVideoMessages)
    ) {
        await UserStore.updateSettings(userId, {
            interfaceLanguage,
            aiProvider: providerChoice,
            aiProviderInstanceId: providerInstanceChoice === DEFAULT_AI_PROVIDER_CHOICE ? undefined : providerInstanceChoice,
            aiResponseLanguage: responseLanguage,
            aiContextSize: contextSizeChoiceToStored(contextSizeChoice),
            aiVoiceMode: voiceMode,
            aiImageOutputMode: imageOutputMode,
            aiChatOnlyMode: chatOnlyMode,
            aiVoiceLikeMediaBehavior: voiceLikeMediaBehavior,
            aiVideoMediaBehavior: videoMediaBehavior,
            aiIgnoreVoiceMessages: ignoreVoiceMessages,
            aiIgnoreVideoMessages: ignoreVideoMessages,
        });
    }

    return {
        userId,
        tier,
        providerChoice,
        providerInstanceChoice,
        effectiveProvider: selectedProviderInstance?.providerType ?? (providerChoice === DEFAULT_AI_PROVIDER_CHOICE ? Environment.DEFAULT_AI_PROVIDER : providerChoice),
        effectiveProviderInstanceId: selectedProviderInstance?.id,
        interfaceLanguage,
        responseLanguage,
        contextSizeChoice,
        contextSize: contextSizeChoiceToStored(contextSizeChoice),
        voiceMode,
        imageOutputMode,
        chatOnlyMode,
        ignoreVoiceMessages,
        ignoreVideoMessages,
        voiceLikeMediaBehavior,
        videoMediaBehavior,
        availableProviderInstances: availableInstances,
        availableProviderChoices,
        availableProviderInstanceChoices,
        availableContextSizeChoices,
        availableVoiceModes,
        availableImageOutputModes: getUserAiImageOutputModes(),
    };
}
export async function resolveEffectiveAiProviderForUser(userId: number | undefined): Promise<AiProvider> {
    if (!userId) return Environment.DEFAULT_AI_PROVIDER;
    return (await ensureValidUserAiSettings(userId)).effectiveProvider;
}

export async function resolveEffectiveAiProviderInstanceForUser(userId: number | undefined): Promise<StoredAiProviderInstance | null> {
    if (!userId) return null;
    const settings = await ensureValidUserAiSettings(userId);
    if (!settings.effectiveProviderInstanceId) return null;
    return DatabaseManager.getAiProviderInstanceById(settings.effectiveProviderInstanceId);
}

export async function resolveAiProviderInstanceRuntimeConfigForUser(userId: number | undefined): Promise<AiProviderInstanceRuntimeConfig | undefined> {
    const instance = await resolveEffectiveAiProviderInstanceForUser(userId);
    return instance ? buildProviderInstanceRuntimeConfig(instance.targets) : undefined;
}

export async function resolveAiProviderInstanceRuntimeConfigForProvider(userId: number | undefined, provider: AiProvider): Promise<AiProviderInstanceRuntimeConfig | undefined> {
    if (!userId) return undefined;

    const settings = await ensureValidUserAiSettings(userId);
    const instance = settings.availableProviderInstances.find(item => item.providerType === provider && item.id === settings.effectiveProviderInstanceId)
        ?? settings.availableProviderInstances.find(item => item.providerType === provider && item.isDefault)
        ?? settings.availableProviderInstances.find(item => item.providerType === provider);

    return instance ? buildProviderInstanceRuntimeConfig(instance.targets) : undefined;
}

export async function resolveAiResponseLanguageForUser(userId: number | undefined): Promise<UserAiResponseLanguage> {
    if (!userId) return DEFAULT_AI_RESPONSE_LANGUAGE;
    return (await ensureValidUserAiSettings(userId)).responseLanguage;
}

export async function resolveAiContextSizeForUser(userId: number | undefined): Promise<number | undefined> {
    if (!userId) return undefined;
    return (await ensureValidUserAiSettings(userId)).contextSize;
}

export async function resolveAiVoiceModeForUser(userId: number | undefined): Promise<UserAiVoiceMode> {
    if (!userId) return DEFAULT_AI_VOICE_MODE;
    return (await ensureValidUserAiSettings(userId)).voiceMode;
}

export async function resolveAiVoiceReactionModeForUser(userId: number | undefined): Promise<string> {
    if (!userId) return DEFAULT_AI_VOICE_REACTION_MODE;
    const user = await UserStore.get(userId);
    return user?.aiVoiceReactionMode ?? DEFAULT_AI_VOICE_REACTION_MODE;
}

export async function resolveAiVoiceReplyModeForUser(userId: number | undefined): Promise<UserAiVoiceReplyMode> {
    if (!userId) return DEFAULT_AI_VOICE_REPLY_MODE;

    const user = await UserStore.get(userId);
    return normalizeAiVoiceReplyMode(user?.aiVoiceReplyMode) ?? DEFAULT_AI_VOICE_REPLY_MODE;
}

export async function resolveAiVoiceSpeedModeForUser(userId: number | undefined): Promise<string> {
    if (!userId) return DEFAULT_AI_VOICE_SPEED_MODE;
    const user = await UserStore.get(userId);
    return user?.aiVoiceSpeedMode ?? DEFAULT_AI_VOICE_SPEED_MODE;
}

export function shouldReplyByVoice(
    mode: UserAiVoiceReplyMode,
    isVoiceLikeInput: boolean,
): boolean | "auto" {
    switch (mode) {
        case AI_VOICE_REPLY_MODE_NEVER:
            return false;
        case AI_VOICE_REPLY_MODE_SOMETIMES:
            return isVoiceLikeInput;
        case AI_VOICE_REPLY_MODE_AI:
            return "auto";
        case AI_VOICE_REPLY_MODE_ALWAYS:
            return true;
    }
}

export async function resolveAiImageOutputModeForUser(userId: number | undefined): Promise<UserAiImageOutputMode> {
    if (!userId) return DEFAULT_AI_IMAGE_OUTPUT_MODE;
    return (await ensureValidUserAiSettings(userId)).imageOutputMode;
}

export async function resolveAiChatOnlyModeForUser(userId: number | undefined): Promise<boolean> {
    if (!userId) return false;
    return (await ensureValidUserAiSettings(userId)).chatOnlyMode;
}

export async function resolveAiIgnoreVoiceMessagesForUser(userId: number | undefined): Promise<boolean> {
    if (!userId) return false;
    return (await ensureValidUserAiSettings(userId)).ignoreVoiceMessages;
}

export async function resolveAiIgnoreVideoMessagesForUser(userId: number | undefined): Promise<boolean> {
    if (!userId) return false;
    return (await ensureValidUserAiSettings(userId)).ignoreVideoMessages;
}

export async function resolveAiVoiceLikeMediaBehaviorForUser(userId: number | undefined): Promise<UserAiMediaBehavior | undefined> {
    if (!userId) return undefined;
    return (await ensureValidUserAiSettings(userId)).voiceLikeMediaBehavior;
}

export async function resolveAiVideoMediaBehaviorForUser(userId: number | undefined): Promise<UserAiMediaBehavior | undefined> {
    if (!userId) return undefined;
    return (await ensureValidUserAiSettings(userId)).videoMediaBehavior;
}

export async function resolveInterfaceLocaleForUser(
    userId: number | undefined,
    telegramLanguageCode?: string,
): Promise<string> {
    if (!userId) {
        return Localization.resolveLocale(DEFAULT_INTERFACE_LANGUAGE, telegramLanguageCode);
    }

    const settings = await ensureValidUserAiSettings(userId);
    const user = await UserStore.get(userId);
    return Localization.resolveLocale(settings.interfaceLanguage, telegramLanguageCode ?? user?.langCode);
}

export async function setUserAiProviderChoice(
    userId: number,
    choice: UserAiProviderInstanceChoice,
): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    const settings = await ensureValidUserAiSettings(userId);

    if (!settings.availableProviderInstanceChoices.includes(choice)) {
        return {ok: false, settings};
    }

    const instance = choice === DEFAULT_AI_PROVIDER_CHOICE ? null : await DatabaseManager.getAiProviderInstanceById(choice);

    await UserStore.updateSettings(userId, {
        interfaceLanguage: settings.interfaceLanguage,
        aiProvider: instance?.providerType,
        aiProviderInstanceId: instance?.id,
        aiResponseLanguage: settings.responseLanguage,
    });

    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserAiContextSizeChoice(
    userId: number,
    choice: UserAiContextSizeChoice,
): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    const settings = await ensureValidUserAiSettings(userId);
    const normalized = normalizeAiContextSizeChoice(choice);

    if (!normalized && normalized !== -1) {
        return {ok: false, settings};
    }

    await UserStore.updateSettings(userId, {
        aiContextSize: contextSizeChoiceToStored(normalized),
    });

    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserAiVoiceMode(
    userId: number,
    mode: UserAiVoiceMode,
): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    const settings = await ensureValidUserAiSettings(userId);

    if (!getUserAiVoiceModes().includes(mode)) {
        return {ok: false, settings};
    }

    await UserStore.updateSettings(userId, {
        aiVoiceMode: mode,
    });

    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserAiImageOutputMode(
    userId: number,
    mode: UserAiImageOutputMode,
): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    const settings = await ensureValidUserAiSettings(userId);

    if (!getUserAiImageOutputModes().includes(mode)) {
        return {ok: false, settings};
    }

    await UserStore.updateSettings(userId, {
        aiImageOutputMode: mode,
    });

    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserAiChatOnlyMode(userId: number, value: boolean): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    await UserStore.updateSettings(userId, {aiChatOnlyMode: value});
    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserAiIgnoreVoiceMessages(userId: number, value: boolean): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    await UserStore.updateSettings(userId, {aiIgnoreVoiceMessages: value});
    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserAiIgnoreVideoMessages(userId: number, value: boolean): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    await UserStore.updateSettings(userId, {aiIgnoreVideoMessages: value});
    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserAiVoiceLikeMediaBehavior(userId: number, behavior: UserAiMediaBehavior): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    const settings = await ensureValidUserAiSettings(userId);

    if (!getUserAiMediaBehaviorChoices().includes(behavior)) {
        return {ok: false, settings};
    }

    await UserStore.updateSettings(userId, {
        aiVoiceLikeMediaBehavior: behavior,
        aiIgnoreVoiceMessages: behavior === AI_MEDIA_BEHAVIOR_IGNORE,
    });

    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserAiVideoMediaBehavior(userId: number, behavior: UserAiMediaBehavior): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    const settings = await ensureValidUserAiSettings(userId);

    if (!getUserAiMediaBehaviorChoices().includes(behavior)) {
        return {ok: false, settings};
    }

    await UserStore.updateSettings(userId, {
        aiVideoMediaBehavior: behavior,
        aiIgnoreVideoMessages: behavior === AI_MEDIA_BEHAVIOR_IGNORE,
    });

    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserAiResponseLanguage(
    userId: number,
    language: UserAiResponseLanguage,
): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    const settings = await ensureValidUserAiSettings(userId);

    if (!Localization.isKnownLanguageChoice(language)) {
        return {ok: false, settings};
    }

    await UserStore.updateSettings(userId, {
        interfaceLanguage: settings.interfaceLanguage,
        aiResponseLanguage: language,
    });

    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}

export async function setUserInterfaceLanguage(
    userId: number,
    language: UserInterfaceLanguage,
): Promise<{ ok: boolean; settings: EffectiveUserAiSettings }> {
    const settings = await ensureValidUserAiSettings(userId);

    if (!Localization.isKnownLanguageChoice(language)) {
        return {ok: false, settings};
    }

    await UserStore.updateSettings(userId, {
        interfaceLanguage: language,
        aiResponseLanguage: settings.responseLanguage,
    });

    return {ok: true, settings: await ensureValidUserAiSettings(userId)};
}
