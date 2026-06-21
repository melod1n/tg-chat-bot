import type {Message} from "typescript-telegram-bot-api";
import {ChatCommand} from "../base/chat-command.js";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {AiProvider} from "../model/ai-provider.js";
import {runUnifiedAi} from "../ai/unified-ai-runner.js";
import {Environment} from "../common/environment.js";

export class MistralChat extends ChatCommand {
    override command = ["mistral", "mistral-chat", "mistral-voice"];
    override argsMode = "required" as const;

    override requirements = Requirements.Build(Requirement.BOT_CREATOR);

    override title = Environment.commandTitles.mistralChat;
    override description = Environment.commandDescriptions.mistralChat;

    override async execute(msg: Message, match?: RegExpExecArray): Promise<void> {
        const command = match?.[1]?.toLowerCase() ?? "";
        await runUnifiedAi({
            provider: AiProvider.MISTRAL,
            msg: msg,
            text: match?.[3] ?? "",
            stream: true,
            synthesizeSpeechResponse: command.endsWith("-voice"),
            useUserProviderInstanceConfig: false,
        });
    }
}
