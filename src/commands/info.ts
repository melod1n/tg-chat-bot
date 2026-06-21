import {ChatCommand} from "../base/chat-command.js";
import type {Message} from "typescript-telegram-bot-api";
import {callbackCommands, commands} from "../index.js";
import {Environment} from "../common/environment.js";
import {logError, replyToMessage} from "../util/utils.js";
import {AiProvider} from "../model/ai-provider.js";
import {aiProviderDisplayName} from "../model/ai-provider.js";
import {Command} from "../base/command.js";
import {getProviderTools} from "../ai/tool-mappers.js";
import {prepareTelegramMarkdownV2} from "../util/markdown-v2-renderer.js";
import {resolveEffectiveAiProviderForUser} from "../common/user-ai-settings.js";
import {getFormattedCapabilities} from "../ai/provider-model-runtime.js";

export class Info extends Command {
    override command = ["info", "v"];

    override title = Environment.commandTitles.info;
    override description = Environment.commandDescriptions.info;

    override async execute(msg: Message): Promise<void> {
        if (!msg.from) return;

        const getToolsInfo = async () => {
            const tools = getProviderTools(provider);
            return Environment.getInfoToolsBlockText(tools.map(t => t.function.name));
        };

        const getCommandsInfo = async () => {
            const cmds = commands.filter(c => !(c instanceof ChatCommand));
            const chatCmds = commands.filter(c => c instanceof ChatCommand);
            const callbackCmds = callbackCommands;
            const publicCmdsLength = cmds.filter(c => c.requirements?.isPublic()).length;
            const privateCmdsLength = cmds.length - publicCmdsLength;
            const chatCmdsLength = chatCmds.length;
            const callbackCmdsLength = callbackCmds.length;

            return Environment.getInfoCommandsBlockText({
                publicCommands: publicCmdsLength,
                privateCommands: privateCmdsLength,
                chatCommands: chatCmdsLength,
                callbackCommands: callbackCmdsLength,
            });
        };

        const provider = await resolveEffectiveAiProviderForUser(msg.from.id);
        // const aiProvidersLength = Object.keys(AiProvider).filter(key => isNaN(Number(key))).length;
        const aiProviders = Object.values(AiProvider).map(aiProviderDisplayName);

        const finalText = [
            `\`\`\`${Environment.runtimeProviderLabelText}`,
            `${Environment.infoSupportedProvidersLabelText}: ${aiProviders.join(", ")}`,
            `${Environment.runtimeProviderCurrentLabelText}: ${aiProviderDisplayName(provider)}`,
            "```",
            "",

            `\`\`\`${Environment.runtimeCapabilitiesLabelText}`,
            (await getFormattedCapabilities(provider)).join("\n"),
            "```",
            "",

            await getToolsInfo(),
            await getCommandsInfo()
        ].join("\n");


        await replyToMessage({
            message: msg,
            text: prepareTelegramMarkdownV2(finalText, {mode: "final"}),
            parse_mode: "MarkdownV2"
        }).catch(logError);
    }
}
