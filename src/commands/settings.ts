import type {Message} from "typescript-telegram-bot-api";
import {Command} from "../base/command.js";
import {UserStore} from "../common/user-store.js";
import {
    ensureValidUserAiSettings,
    normalizeAiContextSizeChoice,
    normalizeAiImageOutputMode,
    normalizeAiVoiceMode,
    setUserAiContextSizeChoice,
    setUserAiImageOutputMode,
    setUserAiVoiceMode,
} from "../common/user-ai-settings.js";
import {buildUserSettingsKeyboard, formatUserSettingsText} from "../common/user-settings-view.js";
import {logError, replyToMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";

export class Settings extends Command {
    override command = ["settings", "config"];
    override argsMode = "optional" as const;

    override title = Environment.commandTitles.settings;
    override description = Environment.commandDescriptions.settings;

    override async execute(msg: Message, match?: RegExpExecArray | null): Promise<void> {
        if (!msg.from) return;

        await UserStore.put(msg.from);
        const args = match?.[3]?.trim();
        let settings = await ensureValidUserAiSettings(msg.from.id);
        let screen: Parameters<typeof formatUserSettingsText>[1] = "main";

        if (args) {
            const [name, ...rest] = args.split(/\s+/);
            const value = rest.join(" ");

            if (name?.toLowerCase() === "context" || name?.toLowerCase() === "ctx") {
                const choice = normalizeAiContextSizeChoice(value);
                if (choice) {
                    settings = (await setUserAiContextSizeChoice(msg.from.id, choice)).settings;
                    screen = "contextSize";
                }
            }

            if (name?.toLowerCase() === "voice" || name?.toLowerCase() === "audio") {
                const mode = normalizeAiVoiceMode(value);
                if (mode) {
                    settings = (await setUserAiVoiceMode(msg.from.id, mode)).settings;
                    screen = "voiceMode";
                } else {
                    screen = "voiceSettings";
                }
            }

            if (name?.toLowerCase() === "image" || name?.toLowerCase() === "images" || name?.toLowerCase() === "output") {
                const mode = normalizeAiImageOutputMode(value || name);
                if (mode) {
                    settings = (await setUserAiImageOutputMode(msg.from.id, mode)).settings;
                    screen = "imageOutput";
                }
            }
        }

        await replyToMessage({
            message: msg,
            text: formatUserSettingsText(settings, screen),
            reply_markup: buildUserSettingsKeyboard(settings, screen),
        }).catch(logError);
    }
}
