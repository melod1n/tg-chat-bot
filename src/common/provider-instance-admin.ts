import type {InlineKeyboardMarkup} from "typescript-telegram-bot-api";
import {Environment} from "./environment.js";
import {getProviderBaseUrl} from "../ai/ai-runtime-target.js";
import {AiProvider, aiProviderDisplayName} from "../model/ai-provider.js";
import type {StoredAiProviderInstance} from "../model/stored-ai-provider-instance.js";

export type ProviderInstanceAdminPromptField = "displayName" | "sortOrder" | "legacyKey" | "configJson" | "baseUrl" | "model" | "apiKey";

const PROVIDER_INSTANCE_ADMIN_PROMPT_PREFIX = "[[PIA|";
const PROVIDER_INSTANCE_ADMIN_CALLBACK_PREFIX = "/settings";

function callbackData(userId: number, screen: string, value?: string | number): string {
    return [PROVIDER_INSTANCE_ADMIN_CALLBACK_PREFIX, String(userId), screen, value].filter(Boolean).join(" ");
}

export function formatProviderInstanceSummary(instance: StoredAiProviderInstance): string {
    const status = instance.enabled ? "on" : "off";
    const defaultFlag = instance.isDefault ? " default" : "";
    const tiers = instance.tiers.length ? instance.tiers.join(",") : "none";
    return `#${instance.id} ${instance.displayName} · ${aiProviderDisplayName(instance.providerType)} · ${status}${defaultFlag} · tiers:${tiers}`;
}

export function formatProviderInstancesListText(instances: StoredAiProviderInstance[]): string {
    return [
        "AI Providers",
        "",
        ...(instances.length ? instances.map(formatProviderInstanceSummary) : ["No provider instances found."]),
    ].join("\n");
}

export function formatProviderInstanceDetailText(instance: StoredAiProviderInstance): string {
    return [
        "AI Provider Instance",
        "",
        formatProviderInstanceDetails(instance),
    ].join("\n");
}

export function buildProviderInstancesListKeyboard(userId: number, instances: StoredAiProviderInstance[]): InlineKeyboardMarkup {
    return {
        inline_keyboard: [
            ...instances.map(instance => [{text: `#${instance.id} ${instance.displayName}`, callback_data: callbackData(userId, "providerDetail", instance.id)}]),
            [{text: "Create provider", callback_data: callbackData(userId, "providerCreate")}],
            [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(userId, "main")}],
        ],
    };
}

export function buildProviderInstanceDetailKeyboard(userId: number, instance: StoredAiProviderInstance): InlineKeyboardMarkup {
    const resolvedBaseUrl = (() => {
        try {
            const config = JSON.parse(instance.configJson ?? "{}");
            return config.targets?.chat?.baseUrl ?? getProviderBaseUrl(instance.providerType) ?? "default";
        } catch {
            return getProviderBaseUrl(instance.providerType) ?? "default";
        }
    })();

    return {
        inline_keyboard: [
            [{text: `Provider type: ${aiProviderDisplayName(instance.providerType)}`, callback_data: callbackData(userId, "providerType", instance.id)}],
            [{text: `Display name: ${instance.displayName}`, callback_data: callbackData(userId, "providerDisplayName", instance.id)}],
            [{text: `Enabled: ${instance.enabled ? "On" : "Off"}`, callback_data: callbackData(userId, "providerEnabled", instance.id)}],
            [{text: `Sort order: ${instance.sortOrder}`, callback_data: callbackData(userId, "providerSortOrder", instance.id)}],
            [{text: `Default: ${instance.isDefault ? "On" : "Off"}`, callback_data: callbackData(userId, "providerDefault", instance.id)}],
            [{text: `Legacy key: ${instance.legacyKey ?? ""}`, callback_data: callbackData(userId, "providerLegacyKey", instance.id)}],
            [{text: `Base URL: ${resolvedBaseUrl}`, callback_data: callbackData(userId, "providerBaseUrl", instance.id)}],
            [{text: `Model: ${(() => { try { return JSON.parse(instance.configJson ?? "{}").targets?.chat?.model ?? "default"; } catch { return "default"; } })()}`, callback_data: callbackData(userId, "providerModel", instance.id)}],
            [{text: "API Key: [set]", callback_data: callbackData(userId, "providerApiKey", instance.id)}],
            [{text: "Config JSON", callback_data: callbackData(userId, "providerConfigJson", instance.id)}],
            [{text: `Tiers: ${formatProviderInstanceTiers(instance)}`, callback_data: callbackData(userId, "providerTiers", instance.id)}],
            [{text: "Delete", callback_data: callbackData(userId, "providerDelete", instance.id)}],
            [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(userId, "providers")}],
        ],
    };
}

export function buildProviderInstanceTypeKeyboard(userId: number, instance: StoredAiProviderInstance): InlineKeyboardMarkup {
    return {
        inline_keyboard: [
            ...Object.values(AiProvider).map(provider => [{
                text: provider === instance.providerType ? `✓ ${aiProviderDisplayName(provider)}` : aiProviderDisplayName(provider),
                callback_data: callbackData(userId, "providerType", `${instance.id}:${provider}`),
            }]),
            [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(userId, "providerDetail", instance.id)}],
        ],
    };
}

export function buildProviderInstanceDeleteKeyboard(userId: number, instance: StoredAiProviderInstance): InlineKeyboardMarkup {
    return {
        inline_keyboard: [
            [{text: "Delete", callback_data: callbackData(userId, "providerDeleteConfirm", instance.id)}],
            [{text: "Cancel", callback_data: callbackData(userId, "providerDetail", instance.id)}],
        ],
    };
}

export function buildProviderInstanceTiersKeyboard(userId: number, instance: StoredAiProviderInstance): InlineKeyboardMarkup {
    const tiers: StoredAiProviderInstance["tiers"][number][] = ["creator", "admin", "user"];

    return {
        inline_keyboard: [
            ...tiers.map(tier => [{
                text: instance.tiers.includes(tier) ? `✓ ${tier}` : tier,
                callback_data: callbackData(userId, "providerTiers", `${instance.id}:${tier}`),
            }]),
            [{text: Environment.userSettingsBackButtonText, callback_data: callbackData(userId, "providerDetail", instance.id)}],
        ],
    };
}

export function formatProviderInstanceDetails(instance: StoredAiProviderInstance): string {
    return [
        `#${instance.id} ${instance.displayName}`,
        `providerType: ${instance.providerType}`,
        `providerLabel: ${aiProviderDisplayName(instance.providerType)}`,
        `displayName: ${instance.displayName}`,
        `enabled: ${instance.enabled ? "true" : "false"}`,
        `sortOrder: ${instance.sortOrder}`,
        `isDefault: ${instance.isDefault ? "true" : "false"}`,
        `legacyKey: ${instance.legacyKey ?? ""}`,
        `configJson: ${redactSecrets(instance.configJson ?? "{}")}`,
        `tiers: ${instance.tiers.length ? instance.tiers.join(", ") : "none"}`,
    ].join("\n");
}

export function formatProviderInstanceTiers(instance: StoredAiProviderInstance): string {
    return instance.tiers.length ? instance.tiers.join(", ") : "none";
}

export function buildProviderInstanceAdminPromptText(instance: StoredAiProviderInstance, field: ProviderInstanceAdminPromptField): string {
    const fieldLabel: Record<ProviderInstanceAdminPromptField, string> = {
        displayName: "display name",
        sortOrder: "sort order",
        legacyKey: "legacy key",
        configJson: "config JSON",
        baseUrl: "base URL",
        model: "model",
        apiKey: "API key",
    };

    const resolvedBaseUrl = (() => {
        try {
            const config = JSON.parse(instance.configJson ?? "{}");
            return config.targets?.chat?.baseUrl ?? getProviderBaseUrl(instance.providerType) ?? "default";
        } catch {
            return getProviderBaseUrl(instance.providerType) ?? "default";
        }
    })();

    return [
        `Edit provider #${instance.id} ${fieldLabel[field]}.`,
        `Current value: ${field === "configJson" ? redactSecrets(instance.configJson ?? "{}") : field === "apiKey" ? "[REDACTED]" : field === "baseUrl" ? resolvedBaseUrl : field === "model" ? ((() => { try { return JSON.parse(instance.configJson ?? "{}").targets?.chat?.model ?? "default"; } catch { return "default"; } })()) : field === "legacyKey" ? (instance.legacyKey ?? "") : field === "sortOrder" ? String(instance.sortOrder) : instance.displayName}`,
        `${PROVIDER_INSTANCE_ADMIN_PROMPT_PREFIX}${field}|${instance.id}]]`,
        field === "configJson"
            ? "Send a valid JSON object."
            : field === "sortOrder"
                ? "Send a number."
                : field === "apiKey"
                    ? "Send the new API key."
                    : field === "model"
                        ? "Send the model name."
                        : "Send the new value.",
    ].join("\n");
}

export function parseProviderInstanceAdminPromptText(text: string | undefined): {field: ProviderInstanceAdminPromptField; providerInstanceId: number} | null {
    if (!text) return null;

    const match = text.match(/\[\[PIA\|(displayName|sortOrder|legacyKey|configJson|baseUrl|model|apiKey)\|(\d+)\]\]/);
    if (!match) return null;

    const field = match[1] as ProviderInstanceAdminPromptField;
    const providerInstanceId = Number(match[2]);
    if (!Number.isSafeInteger(providerInstanceId) || providerInstanceId <= 0) return null;

    return {field, providerInstanceId};
}

export function normalizeProviderInstanceAdminPromptValue(field: ProviderInstanceAdminPromptField, value: string): string | number | null | undefined {
    const trimmed = value.trim();

    switch (field) {
        case "displayName":
            return trimmed.length ? trimmed : undefined;
        case "sortOrder": {
            if (!trimmed.length) return undefined;
            const number = Number(trimmed);
            return Number.isSafeInteger(number) ? number : undefined;
        }
        case "legacyKey":
            return trimmed.length ? trimmed : null;
        case "configJson":
            return trimmed.length ? trimmed : undefined;
        case "baseUrl":
            return trimmed.length ? trimmed : null;
        case "model":
            return trimmed.length ? trimmed : undefined;
        case "apiKey":
            return trimmed.length ? trimmed : undefined;
    }
}

export function normalizeProviderInstanceType(value: string | undefined | null): AiProvider | undefined {
    if (!value) return undefined;
    return Object.values(AiProvider).includes(value as AiProvider) ? value as AiProvider : undefined;
}

function redactSecrets(json: string): string {
    try {
        const obj = JSON.parse(json);
        redactRecursive(obj);
        return JSON.stringify(obj, null, 2);
    } catch {
        return json;
    }
}

function redactRecursive(obj: unknown): void {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
        for (const item of obj) redactRecursive(item);
        return;
    }
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
        const lowerKey = key.toLowerCase();
        if (
            lowerKey === "apikey" ||
            lowerKey === "api_key" ||
            lowerKey === "authorization" ||
            lowerKey === "token" ||
            lowerKey === "secret" ||
            lowerKey === "password" ||
            lowerKey === "passwd" ||
            lowerKey === "cookie" ||
            lowerKey === "session" ||
            lowerKey === "key"
        ) {
            (obj as Record<string, unknown>)[key] = "[REDACTED]";
        } else {
            redactRecursive(value);
        }
    }
}
