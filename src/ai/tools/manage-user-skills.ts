import path from "node:path";
import {mkdir, readFile, writeFile, unlink, readdir, stat} from "node:fs/promises";
import {Environment} from "../../common/environment.js";
import {parseFrontmatter} from "../../common/yaml-utils.js";
import {skillRegistry} from "../../skills/registry.js";
import {skillContext} from "../../skills/context.js";
import {asNonEmptyString} from "./utils.js";
import {toolsLogger} from "./tool-logger.js";
import type {AiJsonObject, AiJsonValue, AiTool} from "../tool-types.js";
import type {SkillFrontmatter, LoadedSkill} from "../../skills/types.js";
import {removeDisabledSkill} from "../../persistence/user-skill-state.js";

const logger = toolsLogger.child("manage-user-skills");

function getUserSkillsDir(userId: number): string {
    return path.join(Environment.DATA_PATH, "memory", String(userId), "skills");
}

function validateSkillName(name: string): boolean {
    return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name);
}

function normalizeStringArray(value: unknown): string[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const items = value.map(item => typeof item === "string" ? item.trim() : "").filter(Boolean);
    return items.length ? items : undefined;
}

function parseTriggers(value: unknown): string[] | undefined {
    if (typeof value === "string") {
        const triggers = value.split(",").map(s => s.trim()).filter(Boolean);
        return triggers.length ? triggers : undefined;
    }
    return normalizeStringArray(value);
}

function hasArg(args: AiJsonObject | undefined, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(args ?? {}, key);
}

function serializeSkillFile(frontmatter: SkillFrontmatter, content: string): string {
    const lines = [
        "---",
        `name: ${frontmatter.name}`,
        `description: ${frontmatter.description}`,
    ];

    if (frontmatter.triggers?.length) {
        lines.push("triggers:", ...frontmatter.triggers.map(t => `  - ${t}`));
    }
    if (frontmatter.tools?.length) {
        lines.push("tools:", ...frontmatter.tools.map(t => `  - ${t}`));
    }
    if (frontmatter.category) {
        lines.push(`category: ${frontmatter.category}`);
    }

    lines.push("---", "", content);
    return lines.join("\n");
}

async function readSkillFile(userId: number, name: string): Promise<LoadedSkill | null> {
    const dir = getUserSkillsDir(userId);

    // 1. Try new folder-based path: name/SKILL.md
    const newPath = path.join(dir, name, "SKILL.md");
    try {
        const fileStat = await stat(newPath);
        if (fileStat.isFile()) {
            const raw = await readFile(newPath, "utf-8");
            const parsed = parseFrontmatter(raw);
            if (parsed) return { frontmatter: parsed.frontmatter as unknown as SkillFrontmatter, content: parsed.content, path: newPath, tools: normalizeStringArray(parsed.frontmatter.tools) ?? [] };
        }
    } catch { /* fall through */ }

    // 2. Fallback: try old flat .md file
    const oldPath = path.join(dir, name + ".md");
    try {
        const fileStat = await stat(oldPath);
        if (fileStat.isFile()) {
            const raw = await readFile(oldPath, "utf-8");
            const parsed = parseFrontmatter(raw);
            if (parsed) return { frontmatter: parsed.frontmatter as unknown as SkillFrontmatter, content: parsed.content, path: oldPath, tools: normalizeStringArray(parsed.frontmatter.tools) ?? [] };
        }
    } catch { /* fall through */ }

    // 3. Try system skill path
    const systemPath = path.resolve("skills", name, "SKILL.md");
    try {
        const fileStat = await stat(systemPath);
        if (fileStat.isFile()) {
            const raw = await readFile(systemPath, "utf-8");
            const parsed = parseFrontmatter(raw);
            if (parsed) return { frontmatter: parsed.frontmatter as unknown as SkillFrontmatter, content: parsed.content, path: systemPath, tools: normalizeStringArray(parsed.frontmatter.tools) ?? [] };
        }
    } catch { /* fall through */ }

    return null;
}

export const manageUserSkillsTool = {
    type: "function",
    function: {
        name: "manage_user_skills",
        description: "Manage personal and system skills — custom instructions you can create, edit, and delete. Personal skills are always active for you. System skills (level: 'system') can only be created by creator-tier users.",
        parameters: {
            type: "object",
            properties: {
                action: {
                    type: "string",
                    enum: ["create", "update", "delete", "list", "get"],
                    description: "Action: create a new skill, update an existing one, delete a skill, list all your skills, or get a skill's content."
                },
                name: {
                    type: "string",
                    description: "Skill name in kebab-case (e.g., 'my-helper', 'code-style'). Required for create, update, delete, get."
                },
                description: {
                    type: "string",
                    description: "Short description of what the skill does. Required for create, optional for update."
                },
                content: {
                    type: "string",
                    description: "Markdown instructions — the skill's body. Include methodology, examples, checklists. Required for create, optional for update."
                },
                triggers: {
                    type: "string",
                    description: "Comma-separated trigger words. Optional for create/update. Example: 'python, django, orm'. On update, an empty string clears triggers."
                },
                level: {
                    type: "string",
                    enum: ["user", "system"],
                    description: "Skill level: 'user' (personal, default) or 'system' (global, creator only). Only creator-tier users can create system skills."
                }
            },
            required: ["action"]
        }
    }
} satisfies AiTool;

export async function manageUserSkills(args?: AiJsonObject): Promise<AiJsonValue> {
    const userId = typeof args?.userId === "number" ? args.userId : undefined;
    if (!userId) return { success: false, error: "User ID required" };
    
    const action = asNonEmptyString(args?.action);
    const name = asNonEmptyString(args?.name) ?? "";
    
    try {
        await mkdir(getUserSkillsDir(userId), { recursive: true });
        
        switch (action) {
            case "list": {
                const dir = getUserSkillsDir(userId);
                let entries: string[];
                try { entries = await readdir(dir); } catch { entries = []; }
                const seen = new Set<string>();
                const skills: Array<{name: string; description: string; level: string; triggers?: string[]}> = [];

                // First pass: check subdirectories for SKILL.md (new format)
                for (const entry of entries) {
                    const entryPath = path.join(dir, entry);
                    try {
                        const st = await stat(entryPath);
                        if (st.isDirectory()) {
                            const skillName = entry;
                            if (seen.has(skillName)) continue;
                            seen.add(skillName);
                            const loaded = await readSkillFile(userId, skillName);
                            skills.push({ name: skillName, description: loaded?.frontmatter.description ?? "", level: "user", triggers: parseTriggers(loaded?.frontmatter.triggers) ?? [] });
                        }
                    } catch { /* skip */ }
                }

                // Second pass: old .md files for backward compat
                for (const entry of entries) {
                    if (!entry.endsWith(".md")) continue;
                    const skillName = entry.replace(/\.md$/, "");
                    if (seen.has(skillName)) continue;
                    seen.add(skillName);
                    const loaded = await readSkillFile(userId, skillName);
                    skills.push({ name: skillName, description: loaded?.frontmatter.description ?? "", level: "user", triggers: parseTriggers(loaded?.frontmatter.triggers) ?? [] });
                }

                // Third pass: scan system skills directory
                const systemSkillsDir = path.resolve("skills");
                let sysEntries: string[];
                try { sysEntries = await readdir(systemSkillsDir); } catch { sysEntries = []; }
                for (const entry of sysEntries) {
                    const entryPath = path.join(systemSkillsDir, entry);
                    try {
                        const st = await stat(entryPath);
                        if (!st.isDirectory()) continue;
                        const skillMdPath = path.join(entryPath, "SKILL.md");
                        const mdSt = await stat(skillMdPath);
                        if (!mdSt.isFile()) continue;
                        const skillName = entry;
                        if (seen.has(skillName)) continue;
                        seen.add(skillName);
                        try {
                            const raw = await readFile(skillMdPath, "utf-8");
                            const parsed = parseFrontmatter(raw);
                            skills.push({ name: skillName, description: (parsed?.frontmatter.description as string) ?? "", level: "system", triggers: parseTriggers(parsed?.frontmatter.triggers) ?? [] });
                        } catch { /* skip malformed system skill */ }
                    } catch { /* skip */ }
                }

                return { success: true, skills };
            }
            
            case "get": {
                if (!name) return { success: false, error: "name required for get" };
                if (!validateSkillName(name)) return { success: false, error: "Invalid skill name. Use kebab-case: lowercase letters, numbers, hyphens." };
                const loaded = await readSkillFile(userId, name);
                if (!loaded) return { success: false, error: `Skill '${name}' not found` };
                return { success: true, skill: { name: loaded.frontmatter.name, description: loaded.frontmatter.description, content: loaded.content, triggers: parseTriggers(loaded.frontmatter.triggers) } };
            }
            
            case "create": {
                if (!name) return { success: false, error: "name required" };
                if (!validateSkillName(name)) return { success: false, error: "Invalid skill name. Use kebab-case: lowercase letters, numbers, hyphens." };
                const description = asNonEmptyString(args?.description);
                if (!description) return { success: false, error: "description required for create" };
                const content = asNonEmptyString(args?.content);
                if (!content) return { success: false, error: "content required for create" };

                const level = asNonEmptyString(args?.level);
                const isSystem = level === "system";

                if (isSystem && userId !== Environment.CREATOR_ID) {
                    return { success: false, error: "Only creator-tier users can create system skills." };
                }

                let filePath: string;
                let category: string;

                if (isSystem) {
                    filePath = path.resolve("skills", name, "SKILL.md");
                    category = "🤖 System";
                } else {
                    filePath = path.join(getUserSkillsDir(userId), name, "SKILL.md");
                    category = "👤 Personal";
                }

                try {
                    const st = await stat(filePath);
                    if (st.isFile()) return { success: false, error: `Skill '${name}' already exists. Use update to modify it.` };
                } catch { /* file doesn't exist, proceed */ }

                // Also check old-format flat .md file for user skills
                if (!isSystem) {
                    const oldPath = path.join(getUserSkillsDir(userId), name + ".md");
                    try {
                        const oldSt = await stat(oldPath);
                        if (oldSt.isFile()) return { success: false, error: `Skill '${name}' already exists (old format). Use update to migrate it.` };
                    } catch { /* file doesn't exist, proceed */ }
                }

                await mkdir(path.dirname(filePath), { recursive: true });

                const triggers = parseTriggers(args?.triggers);
                const frontmatter: SkillFrontmatter = { name, description, triggers, category };
                const fileContent = serializeSkillFile(frontmatter, content);

                await writeFile(filePath, fileContent, "utf-8");

                const loadedSkill: LoadedSkill = { frontmatter, content, path: filePath, tools: [] };

                if (isSystem) {
                    skillRegistry.addSystemSkill(userId, loadedSkill);
                } else {
                    skillRegistry.addUserSkill(userId, loadedSkill);
                }

                // Auto-activate the newly created skill
                await removeDisabledSkill(userId, name);
                skillContext.activate(userId, name, "user");

                logger.debug("create.done", { userId, name, level: isSystem ? "system" : "user" });
                return { success: true, name, action: "created", ...(isSystem ? { level: "system" } : {}) };
            }
            
            case "update": {
                if (!name) return { success: false, error: "name required" };
                if (!validateSkillName(name)) return { success: false, error: "Invalid skill name" };

                const existing = await readSkillFile(userId, name);
                if (!existing) return { success: false, error: `Skill '${name}' not found` };

                const newDescription = asNonEmptyString(args?.description) ?? existing.frontmatter.description;
                const newContent = asNonEmptyString(args?.content) ?? existing.content;
                const newTriggers = hasArg(args, "triggers")
                    ? parseTriggers(args?.triggers)
                    : parseTriggers(existing.frontmatter.triggers);

                const isSystemSkill = existing.path.startsWith(path.resolve("skills") + path.sep);
                if (isSystemSkill && userId !== Environment.CREATOR_ID) {
                    return { success: false, error: "Only creator-tier users can manage system skills." };
                }

                // Use new folder-based path unless it's already a system path
                const filePath = isSystemSkill
                    ? existing.path
                    : path.join(getUserSkillsDir(userId), name, "SKILL.md");

                const tools = normalizeStringArray(existing.frontmatter.tools) ?? existing.tools;
                const category = existing.frontmatter.category;
                const frontmatter: SkillFrontmatter = { name, description: newDescription, triggers: newTriggers, tools, category };
                const fileContent = serializeSkillFile(frontmatter, newContent);

                await mkdir(path.dirname(filePath), { recursive: true });
                await writeFile(filePath, fileContent, "utf-8");

                // Clean up old-format flat .md file if we migrated to folder-based path
                if (!isSystemSkill && existing.path !== filePath) {
                    try { await unlink(existing.path); } catch { /* skip if already gone */ }
                }

                const updatedSkill: LoadedSkill = { frontmatter, content: newContent, path: filePath, tools };

                if (isSystemSkill) {
                    skillRegistry.addSystemSkill(userId, updatedSkill);
                } else {
                    skillRegistry.addUserSkill(userId, updatedSkill);
                }

                logger.debug("update.done", { userId, name, system: isSystemSkill });
                return { success: true, name, action: "updated" };
            }
            
            case "delete": {
                if (!name) return { success: false, error: "name required" };
                if (!validateSkillName(name)) return { success: false, error: "Invalid skill name. Use kebab-case: lowercase letters, numbers, hyphens." };

                const existing = await readSkillFile(userId, name);
                if (!existing) return { success: false, error: `Skill '${name}' not found` };

                const isSystemSkill = existing.path.startsWith(path.resolve("skills") + path.sep);
                if (isSystemSkill && userId !== Environment.CREATOR_ID) {
                    return { success: false, error: "Only creator-tier users can manage system skills." };
                }

                try { await unlink(existing.path); } catch { return { success: false, error: `Failed to delete skill '${name}'` }; }
                skillRegistry.removeUserSkill(userId, name);
                if (isSystemSkill) skillRegistry.removeSystemSkill(name);
                skillContext.deactivate(userId, name);
                logger.debug("delete.done", { userId, name, system: isSystemSkill });
                return { success: true, name, action: "deleted" };
            }
            
            default:
                return { success: false, error: `Unknown action: ${action}` };
        }
    } catch (error) {
        logger.error("failed", { error: error instanceof Error ? error.message : String(error) });
        return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
}

export const manageUserSkillsToolPrompt = [
    "Use `manage_user_skills` to create, edit, or delete personal and system skills.",
    "- `action: \"create\"` — create a new skill (requires name, description, content).",
    "- `action: \"update\"` — modify an existing skill (requires name; description/content/triggers are optional; pass triggers as an empty string to clear them).",
    "- `action: \"delete\"` — remove a skill permanently (requires name).",
    "- `action: \"list\"` — show all available skills including system skills (no other params).",
    "- `action: \"get\"` — read a skill's full content (requires name).",
    "",
    "Skill names must be kebab-case: lowercase letters, numbers, hyphens (e.g., 'my-coding-style').",
    "Personal skills are always active — once created, they influence all your responses automatically.",
    "Create skills when the user teaches you a pattern, preference, or workflow they want you to remember.",
    "",
    "System skills: Use the `level` parameter with value \"system\" to create global skills (creator only).",
    "System skills are available to all users and appear in the `list` action with `level: \"system\"`.",
    "The default `level` is \"user\" for personal skills scoped to the current user.",
].join("\n");
