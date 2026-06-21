import {Environment} from "../common/environment.js";
import type {LoadedSkill, SkillFrontmatter} from "./types.js";

export class SkillRegistry {
    private skills: LoadedSkill[] = [];
    private userSkills = new Map<number, Map<string, LoadedSkill>>();
    private skillGatedTools: Map<string, string> = new Map();

    /** Returns the set of all tool names that are gated behind at least one skill. */
    getGatedToolNames(): Set<string> {
        return new Set(this.skillGatedTools.keys());
    }

    /** Returns whether a specific tool is gated by any skill. */
    isToolGated(toolName: string): boolean {
        return this.skillGatedTools.has(toolName);
    }

    init(skills: LoadedSkill[]): void {
        this.skills = skills;
        for (const skill of skills) {
            for (const tool of skill.tools) {
                this.skillGatedTools.set(tool, skill.frontmatter.name);
            }
        }
    }

    get(name: string): LoadedSkill | undefined {
        const lower = name.toLowerCase();
        return this.skills.find(s => s.frontmatter.name.toLowerCase() === lower);
    }

    search(query: string): LoadedSkill[] {
        const lower = query.toLowerCase();
        const results = this.skills.map(skill => {
            const nameMatch = skill.frontmatter.name.toLowerCase().includes(lower);
            const descMatch = skill.frontmatter.description.toLowerCase().includes(lower);
            const triggerMatch = skill.frontmatter.triggers?.some(t => t.toLowerCase().includes(lower)) ?? false;

            let score = 0;
            if (nameMatch) score += 0.5;
            if (descMatch) score += 0.3;
            if (triggerMatch) score += 0.2;

            return {skill, score};
        });

        return results
            .filter(r => r.score > 0)
            .sort((a, b) => b.score - a.score)
            .map(r => r.skill);
    }

    list(): LoadedSkill[] {
        return [...this.skills];
    }

    findByTrigger(text: string): LoadedSkill[] {
        const lower = text.toLowerCase();
        return this.skills.filter(s =>
            s.frontmatter.triggers?.some(t => lower.includes(t.toLowerCase())) ?? false,
        );
    }

    getByCategory(category: string): LoadedSkill[] {
        const lower = category.toLowerCase();
        return this.skills.filter(s =>
            s.frontmatter.category?.toLowerCase() === lower,
        );
    }

    getCategories(): string[] {
        const cats = new Set<string>();
        for (const s of this.skills) {
            if (s.frontmatter.category) {
                cats.add(s.frontmatter.category);
            }
        }
        return [...cats].sort();
    }

    addUserSkill(userId: number, skill: LoadedSkill): void {
        let userMap = this.userSkills.get(userId);
        if (!userMap) {
            userMap = new Map();
            this.userSkills.set(userId, userMap);
        }
        userMap.set(skill.frontmatter.name.toLowerCase(), skill);
        for (const tool of skill.tools) {
            this.skillGatedTools.set(tool, skill.frontmatter.name);
        }
    }

    addSystemSkill(userId: number, skill: LoadedSkill): void {
        // Add to the system skills array, replacing any existing entry by name
        const existingIdx = this.skills.findIndex(
            s => s.frontmatter.name.toLowerCase() === skill.frontmatter.name.toLowerCase(),
        );
        if (existingIdx !== -1) {
            this.skills[existingIdx] = skill;
        } else {
            this.skills.push(skill);
        }
        // Also add to userSkills so the creator can use it
        let userMap = this.userSkills.get(userId);
        if (!userMap) {
            userMap = new Map();
            this.userSkills.set(userId, userMap);
        }
        userMap.set(skill.frontmatter.name.toLowerCase(), skill);
        // Register gated tools
        for (const tool of skill.tools) {
            this.skillGatedTools.set(tool, skill.frontmatter.name);
        }
    }

    removeUserSkill(userId: number, skillName: string): boolean {
        const userMap = this.userSkills.get(userId);
        if (!userMap) return false;
        return userMap.delete(skillName.toLowerCase());
    }

    removeSystemSkill(name: string): boolean {
        const lower = name.toLowerCase();
        const idx = this.skills.findIndex(s => s.frontmatter.name.toLowerCase() === lower);
        if (idx === -1) return false;
        this.skills.splice(idx, 1);
        return true;
    }

    getUserSkills(userId: number): LoadedSkill[] {
        const userMap = this.userSkills.get(userId);
        if (!userMap) return [];
        return [...userMap.values()];
    }

    getUserSkill(userId: number, skillName: string): LoadedSkill | undefined {
        const userMap = this.userSkills.get(userId);
        if (!userMap) return undefined;
        return userMap.get(skillName.toLowerCase());
    }

    hasUserSkills(userId: number): boolean {
        const userMap = this.userSkills.get(userId);
        return userMap !== undefined && userMap.size > 0;
    }

    async loadUserSkillsFromDisk(userId: number): Promise<void> {
        if (this.hasUserSkills(userId)) return;

        const {readdir, readFile} = await import("node:fs/promises");
        const {join} = await import("node:path");

        const dir = join(Environment.DATA_PATH, "memory", String(userId), "skills");
        let entries: string[];
        try { entries = await readdir(dir); } catch { return; }

        for (const entry of entries) {
            const entryPath = join(dir, entry);
            let filePath: string | null = null;

            try {
                const {stat} = await import("node:fs/promises");
                const entryStat = await stat(entryPath);

                if (entryStat.isDirectory()) {
                    // New format: entry/SKILL.md
                    const candidate = join(entryPath, "SKILL.md");
                    const candidateStat = await stat(candidate);
                    if (candidateStat.isFile()) filePath = candidate;
                } else if (entry.endsWith(".md")) {
                    // Old format: entry.md (backward compat)
                    filePath = entryPath;
                }
            } catch { continue; }

            if (!filePath) continue;

            try {
                const raw = await readFile(filePath, "utf-8");
                const parts = raw.split("---");
                if (parts.length < 3) continue;
                const yamlBlock = parts[1]!;
                const content = parts.slice(2).join("---").trim();

                const frontmatter: any = {};
                let currentArrayKey: string | null = null;
                for (const line of yamlBlock.split("\n")) {
                    const t = line.trim();
                    if (!t || t.startsWith("#")) continue;
                    const arrMatch = /^\s*-\s+(.+)/.exec(line);
                    if (arrMatch && currentArrayKey) {
                        if (!Array.isArray(frontmatter[currentArrayKey])) frontmatter[currentArrayKey] = [];
                        frontmatter[currentArrayKey].push(arrMatch[1]!.trim());
                        continue;
                    }
                    currentArrayKey = null;
                    const kv = /^([a-zA-Z_]+)\s*:\s*(.*)/.exec(t);
                    if (kv) {
                        frontmatter[kv[1]!] = kv[2]!.trim() || [];
                        if (!kv[2]!.trim()) currentArrayKey = kv[1]!;
                    }
                }
                if (frontmatter.name && frontmatter.description) {
                    this.addUserSkill(userId, {
                        frontmatter: frontmatter as SkillFrontmatter,
                        content,
                        path: filePath,
                        tools: frontmatter.tools ?? [],
                    });
                }
            } catch { /* skip */ }
        }
    }
}

export const skillRegistry = new SkillRegistry();
