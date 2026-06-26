import type {Message} from "typescript-telegram-bot-api";
import {TelegramError} from "typescript-telegram-bot-api/dist/errors.js";
import {Command} from "../base/command.js";
import {logError} from "../util/utils.js";
import {bot} from "../index.js";
import {Environment} from "../common/environment.js";
import {skillRegistry} from "../skills/registry.js";
import {hydrateUserSkills} from "../skills/hydrate-user-skills.js";
import {
    buildFullSkillsAccordionState,
    buildSearchSkillsAccordionState,
    rememberSkillsAccordionView,
    renderSkillsAccordion,
    type SkillsAccordionState,
} from "../callback_commands/skill-toggle.js";

function rememberSentSkillsAccordionView(message: Message, state: SkillsAccordionState): void {
    rememberSkillsAccordionView(message.chat.id, message.message_id, state);
}

async function sendSkillsAccordionMessage(msg: Message, state: SkillsAccordionState): Promise<void> {
    if (!msg.from?.id) return;

    const rendered = renderSkillsAccordion(state);
    await bot.sendRichMessage({
        chat_id: msg.from.id,
        rich_message: {markdown: rendered.markdown},
        reply_markup: rendered.reply_markup,
    }).then(async (sentMessage) => {
        rememberSentSkillsAccordionView(sentMessage, state);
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
                    rich_message: {markdown: rendered.markdown},
                    reply_markup: rendered.reply_markup,
                }).then((sentMessage) => {
                    rememberSentSkillsAccordionView(sentMessage, state);
                }).catch(logError);
            }
        }
    });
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
            const state = buildSearchSkillsAccordionState(msg.from.id, query);

            if (!state) {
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

            await sendSkillsAccordionMessage(msg, state);
            return;
        }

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

        await sendSkillsAccordionMessage(msg, buildFullSkillsAccordionState(msg.from.id));
    }
}
