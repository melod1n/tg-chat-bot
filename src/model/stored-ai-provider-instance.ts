import type {AiProvider} from "./ai-provider.js";
import type {UserTier} from "../common/user-ai-settings.js";

export type StoredAiProviderInstance = {
    id: number;
    providerType: AiProvider;
    displayName: string;
    enabled: boolean;
    sortOrder: number;
    isDefault: boolean;
    legacyKey?: string;
    configJson?: string;
    createdAt?: string;
    updatedAt?: string;
    tiers: UserTier[];
};
