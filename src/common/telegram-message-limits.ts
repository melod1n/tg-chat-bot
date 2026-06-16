export const TELEGRAM_RICH_TEXT_LIMIT = 32768;
export const TELEGRAM_CAPTION_LIMIT = 1024;

export function getTelegramTextLimit(isPremiumBot: boolean): number {
    return isPremiumBot ? 8192 : 4096;
}

export function truncateTelegramText(value: string, limit: number): string {
    if (value.length <= limit) return value;
    return value.slice(0, Math.max(0, limit - 1));
}
