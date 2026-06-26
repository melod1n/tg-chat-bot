import type {Message} from "typescript-telegram-bot-api";
import {Command} from "../base/command.js";
import {logError, sendMessage} from "../util/utils.js";
import {Environment} from "../common/environment.js";
import {skillRegistry} from "../skills/registry.js";
import {skillContext} from "../skills/context.js";
import {hydrateUserSkills} from "../skills/hydrate-user-skills.js";
import {buildSkillToggleButton} from "../callback_commands/skill-toggle.js";

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function formatSkillDetailsHtml(title: string, description: string): string {
    return `${title}\n\n<tg-spoiler>${escapeHtml(description)}</tg-spoiler>`;
}

export class Skill extends Command {
    override argsMode = "required" as const;

    override title = Environment.commandTitles.skill;
    override description = Environment.commandDescriptions.skill;

    override async execute(msg: Message, match?: RegExpExecArray) {
        if (!msg.from?.id) return;

        await hydrateUserSkills(msg.from.id);

        const skillName = match?.[3]?.trim();
        if (!skillName) {
            await sendMessage({
                message: msg,
                text: Environment.getSkillUsageText,
            }).catch(logError);
            return;
        }

        // Check per-user skills first
        const userSkill = skillRegistry.getUserSkill(msg.from.id, skillName);
        if (userSkill) {
            const isActive = skillContext.isActive(msg.from.id, userSkill.frontmatter.name);
            const toggleKeyboard = buildSkillToggleButton(userSkill.frontmatter.name, isActive, "user");
            await sendMessage({
                message: msg,
                text: Environment.getSkillPersonalActivatedHtml(userSkill.frontmatter.name, userSkill.frontmatter.description),
                parse_mode: "HTML",
                reply_markup: toggleKeyboard,
            }).catch(logError);
            return;
        }

        // Fall through to system skill logic
        const skill = skillRegistry.get(skillName);
        if (!skill) {
            const suggestions = skillRegistry.search(skillName);
            if (suggestions.length > 0) {
                const names = suggestions.map(s => `\`${s.frontmatter.name}\``).join(", ");
                await sendMessage({
                    message: msg,
                    text: Environment.getSkillSuggestionsText(names),
                    parse_mode: "Markdown",
                }).catch(logError);
            } else {
                await sendMessage({
                    message: msg,
                    text: Environment.getSkillNotFoundText(skillName),
                }).catch(logError);
            }
            return;
        }

        if (skillContext.isActive(msg.from.id, skill.frontmatter.name)) {
            const toggleKeyboard = buildSkillToggleButton(skill.frontmatter.name, true, "system");
            await sendMessage({
                message: msg,
                text: Environment.getSkillAlreadyActiveText(skillName),
                parse_mode: "Markdown",
                reply_markup: toggleKeyboard,
            }).catch(logError);
            return;
        }

        skillContext.activate(msg.from.id, skill.frontmatter.name, "user");

        const toggleKeyboard = buildSkillToggleButton(skill.frontmatter.name, true, "system");
        await sendMessage({
            message: msg,
            text: Environment.getSkillActivatedHtml(skill.frontmatter.name, skill.frontmatter.description),
            parse_mode: "HTML",
            reply_markup: toggleKeyboard,
        }).catch(logError);
    }
}
