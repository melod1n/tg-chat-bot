import {readdir, readFile} from "node:fs/promises";
import {join, resolve, sep} from "node:path";
import {parseFrontmatter} from "../common/yaml-utils.js";
import type {LoadedSkill, SkillFrontmatter} from "./types.js";

export class SkillLoader {
    async loadAll(skillsDir: string): Promise<LoadedSkill[]> {
        const skills: LoadedSkill[] = [];

        let entries: import("node:fs").Dirent[];
        try {
            entries = await readdir(skillsDir, {withFileTypes: true});
        } catch {
            console.warn(`[SkillLoader] Cannot read skills directory: ${skillsDir}`);
            return skills;
        }

        for (const entry of entries) {
            if (!entry.isDirectory()) continue;

            const skillFilePath = join(skillsDir, entry.name, "SKILL.md");
            const resolved = resolve(skillFilePath);
            const skillsDirResolved = resolve(skillsDir);
            if (!resolved.startsWith(skillsDirResolved + sep) && resolved !== skillsDirResolved) {
                console.warn(`[SkillLoader] Path traversal blocked: ${entry.name}`);
                continue;
            }

            try {
                const raw = await readFile(skillFilePath, "utf-8");
                const parsed = parseFrontmatter(raw);
                if (!parsed) {
                    console.warn(`[SkillLoader] Skipping malformed skill: ${skillFilePath}`);
                    continue;
                }
                skills.push({
                    frontmatter: parsed.frontmatter as unknown as SkillFrontmatter,
                    content: parsed.content,
                    path: skillFilePath,
                    tools: (parsed.frontmatter.tools as string[]) ?? [],
                });
            } catch {
                console.warn(`[SkillLoader] Skipping unreadable skill: ${skillFilePath}`);
            }
        }

        return skills;
    }
}
