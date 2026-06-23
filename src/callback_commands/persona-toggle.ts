import type {CallbackQuery, InlineKeyboardMarkup} from "typescript-telegram-bot-api";
import {CallbackCommand} from "../base/callback-command.js";
import {personaContext} from "../personas/context.js";
import {personaRegistry} from "../personas/registry.js";
import {hydrateUserPersonas} from "../personas/hydrate-user-personas.js";
import {bot} from "../index.js";
import {Environment} from "../common/environment.js";

const PERSONA_TOGGLE_PREFIX = "/persona_toggle";

export class PersonaToggle extends CallbackCommand {
    override data = PERSONA_TOGGLE_PREFIX;
    override text = "";

    override async execute(query: CallbackQuery): Promise<void> {
        if (!query.message || !query.data || !query.from) return;

        const parts = query.data.split(/\s+/);
        if (parts.length < 2) return;

        const action = parts[1]!;
        const userId = query.from.id;

        // Handle Close button
        if (action === "close") {
            try {
                await bot.deleteMessage({
                    chat_id: query.message.chat.id,
                    message_id: query.message.message_id,
                });
            } catch { /* ignore */ }
            return;
        }

        // Handle Refresh button
        if (action === "refresh") {
            await hydrateUserPersonas(userId);
            const keyboard = buildPersonasKeyboard(userId);
            try {
                await bot.editMessageReplyMarkup({
                    chat_id: query.message.chat.id,
                    message_id: query.message.message_id,
                    reply_markup: keyboard,
                });
            } catch { /* ignore */ }
            return;
        }

        // Handle Deactivate button
        if (action === "deactivate") {
            await hydrateUserPersonas(userId);
            personaContext.deactivate(userId);
            const keyboard = buildPersonasKeyboard(userId);
            try {
                await bot.editMessageReplyMarkup({
                    chat_id: query.message.chat.id,
                    message_id: query.message.message_id,
                    reply_markup: keyboard,
                });
            } catch { /* ignore */ }
            return;
        }

        if (action === "toggle_enabled") {
            await hydrateUserPersonas(userId);
            if (Environment.ENABLE_PERSONAS) {
                personaContext.setEnabled(userId, !personaContext.isUserEnabled(userId));
            }
            const keyboard = buildPersonasKeyboard(userId);
            try {
                await bot.editMessageReplyMarkup({
                    chat_id: query.message.chat.id,
                    message_id: query.message.message_id,
                    reply_markup: keyboard,
                });
            } catch { /* ignore */ }
            return;
        }

        // Toggle persona: /persona_toggle <type> <name>
        if (parts.length < 3) return;
        const type = parts[1] as "system" | "user";
        const name = parts.slice(2).join(" ");
        if (type !== "system" && type !== "user") return;

        await hydrateUserPersonas(userId);

        const activeName = personaContext.getActive(userId);
        const clickedNameLower = name.toLowerCase();

        if (activeName === clickedNameLower) {
            // Clicking the active persona = deactivate
            personaContext.deactivate(userId);
        } else {
            // Activate new persona (auto-replaces any previous)
            const persona = type === "user"
                ? personaRegistry.getUserPersona(userId, name)
                : personaRegistry.get(name);
            if (!persona) return;
            personaContext.activate(userId, persona.frontmatter.name);
        }

        const newKeyboard = buildPersonasKeyboard(userId);
        try {
            await bot.editMessageReplyMarkup({
                chat_id: query.message.chat.id,
                message_id: query.message.message_id,
                reply_markup: newKeyboard,
            });
        } catch { /* ignore */ }
    }
}

export function buildPersonasKeyboard(userId: number): InlineKeyboardMarkup {
    const flat: InlineKeyboardMarkup["inline_keyboard"][number] = [];

    const activeName = personaContext.getActive(userId);
    const enabled = personaContext.isUserEnabled(userId);

    flat.push({
        text: Environment.ENABLE_PERSONAS
            ? enabled ? "⏸ Disable personas" : "▶ Enable personas"
            : "🚫 Personas disabled by env",
        callback_data: `${PERSONA_TOGGLE_PREFIX} toggle_enabled`,
    });

    // System personas
    const systemPersonas = personaRegistry.list();
    for (const persona of systemPersonas) {
        const isActive = persona.frontmatter.name.toLowerCase() === activeName;
        flat.push({
            text: isActive ? `✅ ${persona.frontmatter.name}` : persona.frontmatter.name,
            callback_data: `${PERSONA_TOGGLE_PREFIX} system ${persona.frontmatter.name}`,
        });
    }

    // User personas
    const userPersonas = personaRegistry.getUserPersonas(userId);
    for (const persona of userPersonas) {
        const isActive = persona.frontmatter.name.toLowerCase() === activeName;
        flat.push({
            text: isActive ? `✅ ${persona.frontmatter.name} 🔒` : `${persona.frontmatter.name} 🔒`,
            callback_data: `${PERSONA_TOGGLE_PREFIX} user ${persona.frontmatter.name}`,
        });
    }

    // Deactivate button (only if a persona is active)
    if (activeName) {
        flat.push({
            text: "⏹ Disable persona",
            callback_data: `${PERSONA_TOGGLE_PREFIX} deactivate`,
        });
    }

    // Chunk into rows of 2
    const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
    for (let i = 0; i < flat.length; i += 2) {
        rows.push(flat.slice(i, i + 2));
    }

    // Refresh button
    rows.push([{
        text: "🔄 Refresh",
        callback_data: `${PERSONA_TOGGLE_PREFIX} refresh`,
    }]);

    // Close button
    rows.push([{
        text: "❌ Close",
        callback_data: `${PERSONA_TOGGLE_PREFIX} close`,
    }]);

    return {inline_keyboard: rows};
}

export function buildPersonaToggleButton(
    personaName: string,
    isActive: boolean,
    type: "system" | "user",
): InlineKeyboardMarkup {
    return {
        inline_keyboard: [[{
            text: isActive ? "⏹ Disable" : "▶ Activate",
            callback_data: `${PERSONA_TOGGLE_PREFIX} ${type} ${personaName}`,
        }]],
    };
}
