import {readdir, readFile} from "node:fs/promises";
import {join, resolve, sep} from "node:path";
import type {LoadedSkill, SkillFrontmatter} from "./types.js";

function parseFrontmatter(raw: string): {
    frontmatter: SkillFrontmatter;
    content: string;
} | null {
    const parts = raw.split("---");
    if (parts.length < 3) return null;

    const yamlBlock = parts[1]!;
    const content = parts.slice(2).join("---").trim();
    const frontmatter = parseYaml(yamlBlock);
    if (!frontmatter.name || !frontmatter.description) return null;

    return {frontmatter: frontmatter as SkillFrontmatter, content};
}

function parseYaml(yaml: string): Partial<SkillFrontmatter> {
    const result: Partial<SkillFrontmatter> = {};
    const lines = yaml.split("\n");
    let currentArrayKey: string | null = null;

    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;

        const arrayMatch = /^\s*-\s+(.+)/.exec(line);
        if (arrayMatch && currentArrayKey) {
            const existing = result[currentArrayKey as keyof SkillFrontmatter];
            if (!Array.isArray(existing)) {
                (result as Record<string, unknown>)[currentArrayKey] = [];
            }
            const arr = result[currentArrayKey as keyof SkillFrontmatter];
            if (Array.isArray(arr)) {
                arr.push(arrayMatch[1]!.trim());
            }
            continue;
        }

        currentArrayKey = null;

        const keyValueMatch = /^([a-zA-Z_]+)\s*:\s*(.*)/.exec(trimmed);
        if (keyValueMatch) {
            const key = keyValueMatch[1]!;
            const value = keyValueMatch[2]!.trim();
            (result as Record<string, unknown>)[key] = value;
            currentArrayKey = key;
        }
    }

    return result;
}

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
                    frontmatter: parsed.frontmatter,
                    content: parsed.content,
                    path: skillFilePath,
                    tools: parsed.frontmatter.tools ?? [],
                });
            } catch {
                console.warn(`[SkillLoader] Skipping unreadable skill: ${skillFilePath}`);
            }
        }

        return skills;
    }
}
