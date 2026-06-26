import type {CallbackQuery, InlineKeyboardMarkup} from "typescript-telegram-bot-api";
import {CallbackCommand} from "../base/callback-command.js";
import {skillContext} from "../skills/context.js";
import {skillRegistry} from "../skills/registry.js";
import {hydrateUserSkills} from "../skills/hydrate-user-skills.js";
import {bot} from "../index.js";
import {Environment} from "../common/environment.js";
import type {LoadedSkill, SkillFrontmatter} from "../skills/types.js";
import {ignoreIfNotChanged, logError} from "../util/utils.js";

const SKILL_TOGGLE_PREFIX = "/skill_toggle";
const SKILLS_ACCORDION_INSTRUCTION = "Tap a skill button below to expand or collapse details.";

type SkillType = "system" | "user";

interface SkillsAccordionItem {
    type: SkillType;
    name: string;
    description: string;
    triggers: string[];
}

interface SkillsAccordionSection {
    title?: string;
    skills: SkillsAccordionItem[];
}

export interface SkillsAccordionState {
    ownerId: number;
    mode: "full" | "search";
    query?: string;
    sections: SkillsAccordionSection[];
    header: string;
    footer: string;
    expandedIndex?: number;
}

const skillsAccordionStates = new Map<string, SkillsAccordionState>();

function getSkillTriggers(frontmatter: SkillFrontmatter): string[] {
    return Array.isArray(frontmatter.triggers)
        ? frontmatter.triggers.map(t => t.trim()).filter(Boolean)
        : [];
}

function formatInlineCode(text: string): string {
    return `\`${text.replace(/[\r\n]+/g, " ").replace(/`/g, "'")}\``;
}

function toAccordionItem(skill: LoadedSkill, type: SkillType): SkillsAccordionItem {
    return {
        type,
        name: skill.frontmatter.name,
        description: skill.frontmatter.description,
        triggers: getSkillTriggers(skill.frontmatter),
    };
}

function getSkillsAccordionKey(chatId: number | string, messageId: number): string {
    return `${chatId}:${messageId}`;
}

function getSkillsAccordionState(message: CallbackQuery["message"]): SkillsAccordionState | undefined {
    if (!message) return undefined;
    return skillsAccordionStates.get(getSkillsAccordionKey(message.chat.id, message.message_id));
}

export function rememberSkillsAccordionView(chatId: number | string, messageId: number, state: SkillsAccordionState): void {
    skillsAccordionStates.set(getSkillsAccordionKey(chatId, messageId), state);
}

function getAccordionItem(state: SkillsAccordionState, index: number): SkillsAccordionItem | undefined {
    let current = 0;
    for (const section of state.sections) {
        for (const skill of section.skills) {
            if (current === index) return skill;
            current++;
        }
    }
    return undefined;
}

function buildSearchHeader(query: string): string {
    return `*Skills matching* ${formatInlineCode(query)}:`;
}

export function buildFullSkillsAccordionState(userId: number): SkillsAccordionState {
    const categories = skillRegistry.getCategories();
    const allSkills = skillRegistry.list();
    const sections: SkillsAccordionSection[] = [];
    const printedSkills = new Set<string>();
    const categoryPrefix = Environment.getSkillsCategoryPrefix;

    for (const category of categories) {
        const catSkills = skillRegistry.getByCategory(category);
        sections.push({
            title: `${categoryPrefix} ${category}`,
            skills: catSkills.map(s => toAccordionItem(s, "system")),
        });
        for (const s of catSkills) {
            printedSkills.add(s.frontmatter.name);
        }
    }

    const uncategorized = allSkills.filter(s => !printedSkills.has(s.frontmatter.name));
    if (uncategorized.length > 0) {
        sections.push({
            title: categories.length > 0 ? `${categoryPrefix} Uncategorized` : undefined,
            skills: uncategorized.map(s => toAccordionItem(s, "system")),
        });
    }

    if (skillRegistry.hasUserSkills(userId)) {
        sections.push({
            title: "*Your personal skills:*",
            skills: skillRegistry.getUserSkills(userId).map(s => toAccordionItem(s, "user")),
        });
    }

    return {
        ownerId: userId,
        mode: "full",
        sections,
        header: Environment.getSkillsListHeaderText,
        footer: Environment.getSkillsFooterText,
    };
}

export function buildSearchSkillsAccordionState(userId: number, query: string): SkillsAccordionState | null {
    const results = skillRegistry.search(query);
    const lowerQuery = query.toLowerCase();
    const userMatches = skillRegistry.getUserSkills(userId).filter(s =>
        s.frontmatter.name.toLowerCase().includes(lowerQuery) ||
        s.frontmatter.description.toLowerCase().includes(lowerQuery) ||
        getSkillTriggers(s.frontmatter).some(t => t.toLowerCase().includes(lowerQuery))
    );

    if (results.length === 0 && userMatches.length === 0) return null;

    const sections: SkillsAccordionSection[] = [];
    if (results.length > 0) {
        sections.push({skills: results.map(s => toAccordionItem(s, "system"))});
    }
    if (userMatches.length > 0) {
        sections.push({
            title: "*Your personal skills:*",
            skills: userMatches.map(s => toAccordionItem(s, "user")),
        });
    }

    return {
        ownerId: userId,
        mode: "search",
        query,
        sections,
        header: buildSearchHeader(query),
        footer: Environment.getSkillsFooterText,
    };
}

export function renderSkillsAccordion(state: SkillsAccordionState): {markdown: string; reply_markup: InlineKeyboardMarkup} {
    const lines: string[] = [state.header, "", SKILLS_ACCORDION_INSTRUCTION, ""];
    const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
    let index = 0;

    for (const section of state.sections) {
        if (section.title) lines.push(section.title);
        for (const skill of section.skills) {
            const isExpanded = state.expandedIndex === index;
            const isActive = skillContext.isActive(state.ownerId, skill.name);
            const marker = isExpanded ? "▼" : "▶";
            const lock = skill.type === "user" ? " 🔒" : "";
            const active = isActive ? "✅ " : "";

            lines.push(`${marker} ${active}${formatInlineCode(skill.name)}${lock}`);
            if (isExpanded) {
                for (const descriptionLine of skill.description.split("\n")) {
                    lines.push(`   ${descriptionLine}`);
                }
                if (skill.triggers.length > 0) {
                    lines.push(`   _Triggers:_ ${skill.triggers.map(formatInlineCode).join(", ")}`);
                }
            }

            rows.push([{
                text: `${marker} ${active}${skill.name}${lock}`,
                callback_data: `${SKILL_TOGGLE_PREFIX} v ${state.ownerId} ${index}`,
            }]);
            if (isExpanded) {
                rows.push([{
                    text: isActive ? "⏹ Deactivate" : "▶ Activate",
                    callback_data: `${SKILL_TOGGLE_PREFIX} t ${state.ownerId} ${index}`,
                }]);
            }
            index++;
        }
        lines.push("");
    }

    if (lines[lines.length - 1] === "") lines.pop();
    lines.push("", state.footer);

    rows.push([{
        text: "🔄 Refresh",
        callback_data: `${SKILL_TOGGLE_PREFIX} r ${state.ownerId}`,
    }]);
    rows.push([{
        text: "❌ Close",
        callback_data: `${SKILL_TOGGLE_PREFIX} c ${state.ownerId}`,
    }]);

    return {
        markdown: lines.join("\n"),
        reply_markup: {inline_keyboard: rows},
    };
}

function parseOwnerId(value: string | undefined): number | null {
    const ownerId = Number(value);
    if (!Number.isSafeInteger(ownerId)) return null;
    return ownerId;
}

function rebuildSkillsAccordionState(state: SkillsAccordionState): SkillsAccordionState {
    if (state.mode === "search" && state.query) {
        return buildSearchSkillsAccordionState(state.ownerId, state.query) ?? buildFullSkillsAccordionState(state.ownerId);
    }
    return buildFullSkillsAccordionState(state.ownerId);
}

async function editSkillsAccordionMessage(message: CallbackQuery["message"], state: SkillsAccordionState): Promise<void> {
    if (!message) return;
    const rendered = renderSkillsAccordion(state);
    await bot.editMessageText({
        chat_id: message.chat.id,
        message_id: message.message_id,
        rich_message: {markdown: rendered.markdown},
        reply_markup: rendered.reply_markup,
    }).catch(ignoreIfNotChanged).then(() => {
        rememberSkillsAccordionView(message.chat.id, message.message_id, state);
    }).catch(logError);
}

export class SkillToggle extends CallbackCommand {
    override data = SKILL_TOGGLE_PREFIX;
    override text = ""; // Not used as standalone button

    override async execute(query: CallbackQuery): Promise<void> {
        if (!query.message || !query.data || !query.from) return;

        const parts = query.data.split(/\s+/);
        if (parts.length < 2) return;

        const action = parts[1]!;
        const userId = query.from.id;

        if (action === "v" || action === "t" || action === "r" || action === "c") {
            const ownerId = parseOwnerId(parts[2]);
            if (ownerId === null || ownerId !== userId) return;

            if (action === "c") {
                skillsAccordionStates.delete(getSkillsAccordionKey(query.message.chat.id, query.message.message_id));
                try {
                    await bot.deleteMessage({
                        chat_id: query.message.chat.id,
                        message_id: query.message.message_id,
                    });
                } catch { /* ignore */ }
                return;
            }

            await hydrateUserSkills(ownerId);

            const currentState = getSkillsAccordionState(query.message);
            if (!currentState) {
                await editSkillsAccordionMessage(query.message, buildFullSkillsAccordionState(ownerId));
                return;
            }
            if (currentState.ownerId !== ownerId) return;

            let state = action === "r"
                ? rebuildSkillsAccordionState(currentState)
                : currentState;

            if (action === "v") {
                const index = Number(parts[3]);
                if (!Number.isSafeInteger(index) || !getAccordionItem(state, index)) return;
                state.expandedIndex = state.expandedIndex === index ? undefined : index;
            }

            if (action === "t") {
                const index = Number(parts[3]);
                const skill = Number.isSafeInteger(index) ? getAccordionItem(state, index) : undefined;
                if (!skill) return;

                if (skillContext.isActive(ownerId, skill.name)) {
                    skillContext.deactivate(ownerId, skill.name);
                } else {
                    const loadedSkill = skill.type === "user"
                        ? skillRegistry.getUserSkill(ownerId, skill.name)
                        : skillRegistry.get(skill.name);
                    if (!loadedSkill) {
                        await editSkillsAccordionMessage(query.message, buildFullSkillsAccordionState(ownerId));
                        return;
                    }
                    skillContext.activate(ownerId, skill.name, "user");
                }
                state.expandedIndex = index;
            }

            await editSkillsAccordionMessage(query.message, state);
            return;
        }

        // Handle Close button
        if (action === "close") {
            skillsAccordionStates.delete(getSkillsAccordionKey(query.message.chat.id, query.message.message_id));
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
