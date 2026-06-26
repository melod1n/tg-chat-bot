import type {AiProvider} from "./ai-provider.js";
import type {AiProviderInstanceTarget} from "../ai/ai-runtime-target.js";

export type UserTier = "creator" | "admin" | "user";

export type StoredAiProviderInstance = {
    id: number;
    providerType: AiProvider;
    displayName: string;
    enabled: boolean;
    sortOrder: number;
    isDefault: boolean;
    legacyKey?: string;
    maxConcurrentRequests: number;
    createdAt?: string;
    updatedAt?: string;
    tiers: UserTier[];
    targets: AiProviderInstanceTarget[];
};
