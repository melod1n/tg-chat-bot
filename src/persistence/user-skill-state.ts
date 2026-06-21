import path from "node:path";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {Environment} from "../common/environment.js";

function activeSkillsFilePath(userId: number): string {
    return path.join(
        Environment.DATA_PATH,
        "memory",
        String(userId),
        "active-skills.json",
    );
}

/**
 * Returns the set of active skill names for a user.
 * Returns empty set if the file does not exist.
 */
export async function loadActiveSkills(userId: number): Promise<Set<string>> {
    const filePath = activeSkillsFilePath(userId);

    try {
        const raw = await readFile(filePath, "utf-8");
        const parsed: unknown = JSON.parse(raw);

        if (!Array.isArray(parsed)) {
            return new Set<string>();
        }

        const skills = new Set<string>();
        for (const item of parsed) {
            if (typeof item === "string" && item.length > 0) {
                skills.add(item);
            }
        }

        return skills;
    } catch (error) {
        if (
            error instanceof Error &&
            "code" in error &&
            (error as NodeJS.ErrnoException).code === "ENOENT"
        ) {
            return new Set<string>();
        }

        throw error;
    }
}

/**
 * Persists the current set of active skill names to disk.
 * Creates the directory if it does not exist.
 */
export async function saveActiveSkills(
    userId: number,
    skills: Set<string>,
): Promise<void> {
    const filePath = activeSkillsFilePath(userId);
    const dir = path.dirname(filePath);

    await mkdir(dir, {recursive: true});

    const sorted = [...skills].sort();
    const json = JSON.stringify(sorted, null, 2);

    await writeFile(filePath, json, "utf-8");
}

/**
 * Convenience: adds a skill to the set and persists.
 * Loads current set, adds the name (lowercase), saves.
 */
export async function addActiveSkill(
    userId: number,
    skillName: string,
): Promise<void> {
    const skills = await loadActiveSkills(userId);
    skills.add(skillName.toLowerCase());
    await saveActiveSkills(userId, skills);
}

/**
 * Convenience: removes a skill from the set and persists.
 * Loads current set, removes the name (lowercase), saves.
 */
export async function removeActiveSkill(
    userId: number,
    skillName: string,
): Promise<void> {
    const skills = await loadActiveSkills(userId);
    skills.delete(skillName.toLowerCase());
    await saveActiveSkills(userId, skills);
}
