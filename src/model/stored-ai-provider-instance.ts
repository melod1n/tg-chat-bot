import type {AiProvider} from "./ai-provider";
import type {UserTier} from "../common/user-ai-settings";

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
