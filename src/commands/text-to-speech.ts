import type {Message} from "typescript-telegram-bot-api";
import {Command} from "../base/command";
import {parseProviderToken} from "../ai/provider-aliases";
import {
    resolveTextToSpeechProviderForUser,
    sendSynthesizedSpeech,
    synthesizeSpeech,
} from "../ai/text-to-speech";
import {resolveAiProviderInstanceRuntimeConfigForProvider} from "../common/user-ai-settings";
import {logError, replyToMessage} from "../util/utils";
import {Environment} from "../common/environment";

export class TextToSpeech extends Command {
    override command = ["tts", "say", "voice"];
    override argsMode = "optional" as const;

    override title = Environment.commandTitles.textToSpeech;
    override description = Environment.commandDescriptions.textToSpeech;

    override async execute(msg: Message, match?: RegExpExecArray | null): Promise<void> {
        if (!msg.from) return;

        const args = match?.[3]?.trim() ?? "";
        const replyText = (msg.reply_to_message?.text ?? msg.reply_to_message?.caption ?? "").trim();
        const [firstToken = "", ...restTokens] = args.split(/\s+/);
        const explicitProvider = parseProviderToken(firstToken);
        const text = explicitProvider
            ? (restTokens.join(" ").trim() || replyText)
            : (args || replyText);

        if (!text.trim()) {
            await replyToMessage({
                message: msg,
                text: Environment.textToSpeechInstructionText,
            }).catch(error => logError(error instanceof Error ? error : String(error)));
            return;
        }

        try {
            const resolved = await resolveTextToSpeechProviderForUser(msg.from.id, explicitProvider);
            const runtimeConfig = !explicitProvider || explicitProvider === resolved.provider
                ? await resolveAiProviderInstanceRuntimeConfigForProvider(msg.from.id, resolved.provider)
                : undefined;
            const speech = await synthesizeSpeech({provider: resolved.provider, text, runtimeConfig});
            await sendSynthesizedSpeech(msg, speech);
        } catch (e) {
            logError(e instanceof Error ? e : String(e));
            await replyToMessage({
                message: msg,
                text: e instanceof Error ? e.message : String(e),
            }).catch(logError);
        }
    }
}
