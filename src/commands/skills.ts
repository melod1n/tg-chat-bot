import type {Message} from "typescript-telegram-bot-api";
import {TelegramError} from "typescript-telegram-bot-api/dist/errors.js";
import {Command} from "../base/command.js";
import {logError} from "../util/utils.js";
import {bot} from "../index.js";
import {Environment} from "../common/environment.js";
import {skillRegistry} from "../skills/registry.js";
import {hydrateUserSkills} from "../skills/hydrate-user-skills.js";
import {buildSkillsKeyboard} from "../callback_commands/skill-toggle.js";
import type {SkillFrontmatter} from "../skills/types.js";

function getSkillTriggers(frontmatter: SkillFrontmatter): string[] {
    return Array.isArray(frontmatter.triggers)
        ? frontmatter.triggers.map(t => t.trim()).filter(Boolean)
        : [];
}

function formatSkillTriggers(frontmatter: SkillFrontmatter): string {
    const triggers = getSkillTriggers(frontmatter);
    if (triggers.length === 0) return "";
    return `\n   _Triggers:_ ${triggers.map(t => `\`${t.replace(/`/g, "'")}\``).join(", ")}`;
}

export class Skills extends Command {
    override argsMode = "optional" as const;

    override title = Environment.commandTitles.skills;
    override description = Environment.commandDescriptions.skills;

    override async execute(msg: Message, match?: RegExpExecArray) {
        if (!msg.from?.id) return;

        await hydrateUserSkills(msg.from.id);

        const query = match?.[3]?.trim();

        if (query) {
            const results = skillRegistry.search(query);
            const userSkills = msg.from?.id ? skillRegistry.getUserSkills(msg.from.id) : [];
            const userMatches = userSkills.filter(s =>
                s.frontmatter.name.toLowerCase().includes(query.toLowerCase()) ||
                s.frontmatter.description.toLowerCase().includes(query.toLowerCase()) ||
                getSkillTriggers(s.frontmatter).some(t => t.toLowerCase().includes(query.toLowerCase()))
            );

            if (results.length === 0 && userMatches.length === 0) {
                await bot.sendRichMessage({
                    chat_id: msg.from.id,
                    rich_message: {markdown: Environment.getSkillsSearchEmptyText(query)},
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
                                rich_message: {markdown: Environment.getSkillsSearchEmptyText(query)},
                            }).catch(logError);
                        }
                    }
                });
                return;
            }

            const lines: string[] = [];
            if (results.length > 0) {
                for (const s of results) {
                    lines.push(`/skill \`${s.frontmatter.name}\` — ${s.frontmatter.description}${formatSkillTriggers(s.frontmatter)}`);
                }
            }
            if (userMatches.length > 0) {
                if (lines.length > 0) lines.push("");
                lines.push("*Your personal skills:*");
                for (const s of userMatches) {
                    lines.push(`/skill \`${s.frontmatter.name}\` — ${s.frontmatter.description} 🔒${formatSkillTriggers(s.frontmatter)}`);
                }
            }
            lines.push("", Environment.getSkillsFooterText);
            const keyboard = buildSkillsKeyboard(msg.from!.id);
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
            return;
        }

        const categories = skillRegistry.getCategories();
        const allSkills = skillRegistry.list();

        if (allSkills.length === 0) {
            await bot.sendRichMessage({
                chat_id: msg.from.id,
                rich_message: {markdown: Environment.getSkillsEmptyText},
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
                            rich_message: {markdown: Environment.getSkillsEmptyText},
                        }).catch(logError);
                    }
                }
            });
            return;
        }

        const lines: string[] = [Environment.getSkillsListHeaderText, ""];
        const printedSkills = new Set<string>();

        const categoryPrefix = Environment.getSkillsCategoryPrefix;
        for (const category of categories) {
            lines.push(`${categoryPrefix} ${category}`);
            const catSkills = skillRegistry.getByCategory(category);
            for (const s of catSkills) {
                lines.push(`/skill \`${s.frontmatter.name}\` — ${s.frontmatter.description}${formatSkillTriggers(s.frontmatter)}`);
                printedSkills.add(s.frontmatter.name);
            }
            lines.push("");
        }

        const uncategorized = allSkills.filter(s => !printedSkills.has(s.frontmatter.name));
        if (uncategorized.length > 0) {
            if (categories.length > 0) {
                lines.push(`${categoryPrefix} Uncategorized`);
            }
            for (const s of uncategorized) {
                lines.push(`/skill \`${s.frontmatter.name}\` — ${s.frontmatter.description}${formatSkillTriggers(s.frontmatter)}`);
            }
            lines.push("");
        }

        lines.push(Environment.getSkillsFooterText);

        // Per-user personal skills
        if (msg.from?.id && skillRegistry.hasUserSkills(msg.from.id)) {
            const userSkills = skillRegistry.getUserSkills(msg.from.id);
            lines.push("", "*Your personal skills:*");
            for (const s of userSkills) {
                lines.push(`/skill \`${s.frontmatter.name}\` — ${s.frontmatter.description} 🔒${formatSkillTriggers(s.frontmatter)}`);
            }
        }

        const keyboard = buildSkillsKeyboard(msg.from!.id);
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
