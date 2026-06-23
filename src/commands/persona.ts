import type {Message} from "typescript-telegram-bot-api";
import {Command} from "../base/command.js";
import {logError, sendMessage} from "../util/utils.js";
import {personaRegistry} from "../personas/registry.js";
import {personaContext} from "../personas/context.js";
import {hydrateUserPersonas} from "../personas/hydrate-user-personas.js";
import {buildPersonaToggleButton} from "../callback_commands/persona-toggle.js";
import {Environment} from "../common/environment.js";

export class Persona extends Command {
    override argsMode = "required" as const;

    override title = Environment.commandTitles.persona;
    override description = Environment.commandDescriptions.persona;

    override async execute(msg: Message, match?: RegExpExecArray) {
        if (!msg.from?.id) return;

        await hydrateUserPersonas(msg.from.id);

        if (!Environment.ENABLE_PERSONAS) {
            await sendMessage({
                message: msg,
                text: "🚫 Personas are disabled by environment.",
            }).catch(logError);
            return;
        }

        const personaName = match?.[3]?.trim();
        if (!personaName) {
            await sendMessage({
                message: msg,
                text: "Usage: /persona \\<name\\>\nUse /personas to see available personas.",
                parse_mode: "Markdown",
            }).catch(logError);
            return;
        }

        const activeName = personaContext.getActive(msg.from.id);
        const personaNameLower = personaName.toLowerCase();

        // Check if this persona is already active
        if (activeName === personaNameLower) {
            const activePersona = personaRegistry.get(personaNameLower) ?? personaRegistry.getUserPersona(msg.from.id, personaNameLower);
            if (activePersona) {
                const toggleKeyboard = buildPersonaToggleButton(
                    activePersona.frontmatter.name, true,
                    personaRegistry.get(personaNameLower) ? "system" : "user",
                );
                await sendMessage({
                    message: msg,
                    text: `Persona *${activePersona.frontmatter.name}* is already active.\n\n${activePersona.frontmatter.description}`,
                    parse_mode: "Markdown",
                    reply_markup: toggleKeyboard,
                }).catch(logError);
                return;
            }
        }

        // Try system persona first, then user persona
        let persona = personaRegistry.get(personaName);
        let type: "system" | "user" = "system";

        if (!persona) {
            persona = personaRegistry.getUserPersona(msg.from.id, personaName);
            type = "user";
        }

        if (!persona) {
            // Suggest close matches
            const allSystem = personaRegistry.list();
            const allUser = personaRegistry.getUserPersonas(msg.from.id);
            const all = [...allSystem, ...allUser];
            const suggestions = all.filter(p =>
                p.frontmatter.name.toLowerCase().includes(personaNameLower),
            );
            if (suggestions.length > 0) {
                const names = suggestions.map(s => `\\\`${s.frontmatter.name}\\\``).join(", ");
                await sendMessage({
                    message: msg,
                    text: `Persona not found. Did you mean: ${names}?`,
                    parse_mode: "Markdown",
                }).catch(logError);
            } else {
                await sendMessage({
                    message: msg,
                    text: `Persona *${personaName}* not found.\nUse /personas to see available personas.`,
                    parse_mode: "Markdown",
                }).catch(logError);
            }
            return;
        }

        // Activate the persona
        personaContext.activate(msg.from.id, persona.frontmatter.name);
        const toggleKeyboard = buildPersonaToggleButton(persona.frontmatter.name, true, type);

        await sendMessage({
            message: msg,
            text: `✅ Persona *${persona.frontmatter.name}* activated.\n\n${persona.frontmatter.description}`,
            parse_mode: "Markdown",
            reply_markup: toggleKeyboard,
        }).catch(logError);
    }
}
