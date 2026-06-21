import type {CallbackQuery, InlineKeyboardMarkup} from "typescript-telegram-bot-api";
import {CallbackCommand} from "../base/callback-command.js";
import {skillContext} from "../skills/context.js";
import {skillRegistry} from "../skills/registry.js";
import {hydrateUserSkills} from "../skills/hydrate-user-skills.js";
import {bot} from "../index.js";

const SKILL_TOGGLE_PREFIX = "/skill_toggle";

export class SkillToggle extends CallbackCommand {
    override data = SKILL_TOGGLE_PREFIX;
    override text = ""; // Not used as standalone button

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
            await hydrateUserSkills(userId);
            const keyboard = buildSkillsKeyboard(userId);
            try {
                await bot.editMessageReplyMarkup({
                    chat_id: query.message.chat.id,
                    message_id: query.message.message_id,
                    reply_markup: keyboard,
                });
            } catch { /* ignore */ }
            return;
        }

        // Toggle skill: /skill_toggle <type> <name>
        if (parts.length < 3) return;
        const type = action as "system" | "user";
        const name = parts.slice(2).join(" ");
        if (type !== "system" && type !== "user") return;

        await hydrateUserSkills(userId);

        if (skillContext.isActive(userId, name)) {
            skillContext.deactivate(userId, name);
        } else {
            const skill = type === "user"
                ? skillRegistry.getUserSkill(userId, name)
                : skillRegistry.get(name);
            if (!skill) return;
            skillContext.activate(userId, name, "user");
        }

        const newKeyboard = buildSkillsKeyboard(userId);
        try {
            await bot.editMessageReplyMarkup({
                chat_id: query.message.chat.id,
                message_id: query.message.message_id,
                reply_markup: newKeyboard,
            });
        } catch { /* ignore */ }
    }
}

// Builds the inline keyboard for /skills listing
export function buildSkillsKeyboard(userId: number): InlineKeyboardMarkup {
    const flat: InlineKeyboardMarkup["inline_keyboard"][number] = [];

    // System skills
    const systemSkills = skillRegistry.list();
    for (const skill of systemSkills) {
        const isActive = skillContext.isActive(userId, skill.frontmatter.name);
        flat.push({
            text: isActive ? `✅ ${skill.frontmatter.name}` : skill.frontmatter.name,
            callback_data: `${SKILL_TOGGLE_PREFIX} system ${skill.frontmatter.name}`,
        });
    }

    // User skills
    const userSkills = skillRegistry.getUserSkills(userId);
    for (const skill of userSkills) {
        const isActive = skillContext.isActive(userId, skill.frontmatter.name);
        flat.push({
            text: isActive ? `✅ ${skill.frontmatter.name} 🔒` : `${skill.frontmatter.name} 🔒`,
            callback_data: `${SKILL_TOGGLE_PREFIX} user ${skill.frontmatter.name}`,
        });
    }

    // Chunk into rows of 2
    const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
    for (let i = 0; i < flat.length; i += 2) {
        rows.push(flat.slice(i, i + 2));
    }

    // Add Refresh button
    rows.push([{
        text: "🔄 Refresh",
        callback_data: `${SKILL_TOGGLE_PREFIX} refresh`,
    }]);

    // Add Close button at the end
    rows.push([{
        text: "❌ Close",
        callback_data: `${SKILL_TOGGLE_PREFIX} close`,
    }]);

    return { inline_keyboard: rows };
}

// Builds a single toggle button for /skill <name> view
export function buildSkillToggleButton(
    skillName: string,
    isActive: boolean,
    type: "system" | "user",
): InlineKeyboardMarkup {
    return {
        inline_keyboard: [[{
            text: isActive ? "⏹ Deactivate" : "▶ Activate",
            callback_data: `${SKILL_TOGGLE_PREFIX} ${type} ${skillName}`,
        }]],
    };
}
