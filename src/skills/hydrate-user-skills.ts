import {skillContext} from "./context.js";
import {skillRegistry} from "./registry.js";
import {loadActiveSkills, saveActiveSkills} from "../persistence/user-skill-state.js";

export async function hydrateUserSkills(userId: number): Promise<void> {
    await skillRegistry.loadUserSkillsFromDisk(userId);

    // If user has manually changed their skills this session,
    // don't overwrite in-memory state with (possibly stale) disk data
    if (skillContext.isManuallyControlled(userId)) return;

    const persisted = await loadActiveSkills(userId);
    const names = [...persisted].filter(name =>
        skillRegistry.get(name) || skillRegistry.getUserSkill(userId, name),
    );

    skillContext.loadPersistedState(userId, names);

    if (names.length !== persisted.size) {
        saveActiveSkills(userId, new Set(names)).catch(() => {});
    }
}
