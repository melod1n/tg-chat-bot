import path from "node:path";
import {access, mkdir, readFile, writeFile} from "node:fs/promises";
import {Environment} from "../common/environment.js";

function activeSkillsFilePath(userId: number): string {
    return path.join(
        Environment.DATA_PATH,
        "memory",
        String(userId),
        "active-skills.json",
    );
}

export function disabledSkillsFilePath(userId: number): string {
    return path.join(
        Environment.DATA_PATH,
        "memory",
        String(userId),
        "disabled-skills.json",
    );
}

export async function activeSkillsFileExists(userId: number): Promise<boolean> {
    try { await access(activeSkillsFilePath(userId)); return true; } catch { return false; }
}

export async function disabledSkillsFileExists(userId: number): Promise<boolean> {
    try { await access(disabledSkillsFilePath(userId)); return true; } catch { return false; }
}

async function loadSkillSet(filePath: string): Promise<Set<string>> {
    try {
        const raw = await readFile(filePath, "utf-8");
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return new Set<string>();
        const skills = new Set<string>();
        for (const item of parsed) {
            if (typeof item === "string" && item.length > 0) skills.add(item.toLowerCase());
        }
        return skills;
    } catch (error) {
        if (
            error instanceof Error &&
            "code" in error &&
            (error as NodeJS.ErrnoException).code === "ENOENT"
        ) return new Set<string>();
        throw error;
    }
}

async function saveSkillSet(filePath: string, skills: Iterable<string>): Promise<void> {
    await mkdir(path.dirname(filePath), {recursive: true});
    const sorted = [...new Set([...skills].map(skill => skill.toLowerCase()))].sort();
    await writeFile(filePath, JSON.stringify(sorted, null, 2), "utf-8");
}

/**
 * Returns the set of active skill names for a user.
 * Returns empty set if the file does not exist.
 */
export async function loadActiveSkills(userId: number): Promise<Set<string>> {
    return loadSkillSet(activeSkillsFilePath(userId));
}

/**
 * Persists the current set of active skill names to disk.
 * Creates the directory if it does not exist.
 */
export async function saveActiveSkills(
    userId: number,
    skills: Iterable<string>,
): Promise<void> {
    await saveSkillSet(activeSkillsFilePath(userId), skills);
}

export async function loadDisabledSkills(userId: number): Promise<Set<string>> {
    return loadSkillSet(disabledSkillsFilePath(userId));
}

export async function saveDisabledSkills(userId: number, skills: Iterable<string>): Promise<void> {
    await saveSkillSet(disabledSkillsFilePath(userId), skills);
}

export async function removeDisabledSkill(userId: number, skillName: string): Promise<void> {
    const skills = await loadDisabledSkills(userId);
    skills.delete(skillName.toLowerCase());
    await saveDisabledSkills(userId, skills);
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

export async function loadEffectiveSkillState(userId: number, availableNames: Iterable<string>): Promise<{
    activeNames: Set<string>;
    disabledNames: Set<string>;
    migratedFromLegacy: boolean;
}> {
    const available = new Set([...availableNames].map(name => name.toLowerCase()));
    let disabledNames = new Set<string>();
    let migratedFromLegacy = false;

    if (await disabledSkillsFileExists(userId)) {
        const loaded = await loadDisabledSkills(userId);
        disabledNames = new Set([...loaded].filter(name => available.has(name)));
        if (disabledNames.size !== loaded.size) await saveDisabledSkills(userId, disabledNames);
    } else if (await activeSkillsFileExists(userId)) {
        const legacyActive = await loadActiveSkills(userId);
        disabledNames = new Set([...available].filter(name => !legacyActive.has(name)));
        await saveDisabledSkills(userId, disabledNames);
        migratedFromLegacy = true;
    } else {
        await saveDisabledSkills(userId, disabledNames);
    }

    const activeNames = new Set([...available].filter(name => !disabledNames.has(name)));
    return {activeNames, disabledNames, migratedFromLegacy};
}
