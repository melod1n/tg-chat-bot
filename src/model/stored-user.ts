export type StoredUser = {
    id: number;
    isBot: boolean;
    firstName: string;
    lastName?: string;
    userName?: string;
    isPremium?: boolean;
    langCode?: string;
    interfaceLanguage?: string;
    aiProvider?: string;
    aiProviderInstanceId?: number;
    aiResponseLanguage?: string;
    aiContextSize?: number;
    aiVoiceMode?: string;
    aiVoiceReactionMode?: string;
    aiVoiceReplyMode?: string;
    aiVoiceSpeedMode?: string;
    aiImageOutputMode?: string;
    aiChatOnlyMode?: boolean;
    aiIgnoreVoiceMessages?: boolean;
    aiIgnoreVideoMessages?: boolean;
    aiVoiceLikeMediaBehavior?: string;
    aiVideoMediaBehavior?: string;
}
