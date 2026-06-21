import type {Message} from "typescript-telegram-bot-api";
import {ChatCommand} from "../base/chat-command.js";
import {Requirements} from "../base/requirements.js";
import {Requirement} from "../base/requirement.js";
import {AiProvider} from "../model/ai-provider.js";
import {runUnifiedAi} from "../ai/unified-ai-runner.js";
import {Environment} from "../common/environment.js";

export class OpenAIChat extends ChatCommand {
    override command = ["openai", "chatgpt", "openai-voice", "chatgpt-voice"];
    override argsMode = "required" as const;

    override requirements = Requirements.Build(Requirement.BOT_CREATOR);

    override title = Environment.commandTitles.openAiChat;
    override description = Environment.commandDescriptions.openAiChat;

    override async execute(msg: Message, match?: RegExpExecArray): Promise<void> {
        const command = match?.[1]?.toLowerCase() ?? "";
        await runUnifiedAi({
            provider: AiProvider.OPENAI,
            msg: msg,
            text: match?.[3] ?? "",
            stream: true,
            think: true,
            synthesizeSpeechResponse: command.endsWith("-voice"),
            useUserProviderInstanceConfig: false,
        });
    }
}
