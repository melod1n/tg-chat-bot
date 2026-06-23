import type {Message} from "typescript-telegram-bot-api";
import {TelegramError} from "typescript-telegram-bot-api/dist/errors.js";
import {Command} from "../base/command.js";
import {logError} from "../util/utils.js";
import {bot} from "../index.js";
import {Environment} from "../common/environment.js";
import {personaRegistry} from "../personas/registry.js";
import {personaContext} from "../personas/context.js";
import {hydrateUserPersonas} from "../personas/hydrate-user-personas.js";
import {buildPersonasKeyboard} from "../callback_commands/persona-toggle.js";

export class Personas extends Command {
    override argsMode = "optional" as const;

    override title = Environment.commandTitles.personas;
    override description = Environment.commandDescriptions.personas;

    override async execute(msg: Message) {
        if (!msg.from?.id) return;

        await hydrateUserPersonas(msg.from.id);

        const systemPersonas = personaRegistry.list();
        const userPersonas = personaRegistry.getUserPersonas(msg.from.id);
        const activeName = personaContext.getActive(msg.from.id);

        const lines: string[] = [];

        if (!Environment.ENABLE_PERSONAS) {
            lines.push("🚫 *Personas are disabled by environment.*", "");
        }

        // Active persona header
        if (activeName) {
            const activePersona = personaRegistry.get(activeName) ?? personaRegistry.getUserPersona(msg.from.id, activeName);
            if (activePersona) {
                lines.push(`*Active persona:* ✅ \`${activePersona.frontmatter.name}\` — ${activePersona.frontmatter.description}`, "");
            }
        } else {
            lines.push("*No active persona.*", "");
        }

        // System personas
        if (systemPersonas.length > 0) {
            lines.push("*System personas:*");
            for (const p of systemPersonas) {
                const marker = p.frontmatter.name.toLowerCase() === activeName ? "✅ " : "";
                lines.push(`${marker}/persona \\\`${p.frontmatter.name}\\\` — ${p.frontmatter.description}`);
            }
            lines.push("");
        }

        // User personas
        if (userPersonas.length > 0) {
            lines.push("*Your personas:*");
            for (const p of userPersonas) {
                const marker = p.frontmatter.name.toLowerCase() === activeName ? "✅ " : "";
                lines.push(`${marker}/persona \\\`${p.frontmatter.name}\\\` — ${p.frontmatter.description} 🔒`);
            }
            lines.push("");
        }

        if (systemPersonas.length === 0 && userPersonas.length === 0) {
            lines.push("No personas available. Ask the AI to create one for you.");
        }

        lines.push("Click a persona to activate it. Click the active one to disable.");

        const keyboard = buildPersonasKeyboard(msg.from.id);
        await bot.sendRichMessage({
            chat_id: msg.from.id,
            rich_message: {markdown: lines.join("\n")},
            reply_markup: keyboard,
        }).then(async () => {
            if (msg.chat.type !== "private") {
                await bot.sendRichMessage({
                    chat_id: msg.chat.id,
                    reply_parameters: {message_id: msg.message_id},
                    rich_message: {markdown: Environment.sentCommandsInDmText},
                }).catch(logError);
            }
        }).catch(async (e) => {
            if (e instanceof TelegramError) {
                if (e.response?.error_code === 403) {
                    await bot.sendRichMessage({
                        chat_id: msg.chat.id,
                        reply_parameters: {message_id: msg.message_id},
                        rich_message: {markdown: Environment.couldNotSendCommandsInDmText},
                    }).catch(logError);
                    await bot.sendRichMessage({
                        chat_id: msg.chat.id,
                        reply_parameters: {message_id: msg.message_id},
                        rich_message: {markdown: lines.join("\n")},
                        reply_markup: keyboard,
                    }).catch(logError);
                }
            }
        });
    }
}
