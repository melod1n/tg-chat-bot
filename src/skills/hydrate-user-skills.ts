import {skillContext} from "./context.js";
import {skillRegistry} from "./registry.js";
import {loadEffectiveSkillState} from "../persistence/user-skill-state.js";

export async function hydrateUserSkills(userId: number): Promise<void> {
    await skillRegistry.loadUserSkillsFromDisk(userId);

    // If user has manually changed their skills this session,
    // don't overwrite in-memory state with (possibly stale) disk data
    if (skillContext.isManuallyControlled(userId)) return;

    const availableNames = [
        ...skillRegistry.list().map(s => s.frontmatter.name),
        ...skillRegistry.getUserSkills(userId).map(s => s.frontmatter.name),
    ];
    const state = await loadEffectiveSkillState(userId, availableNames);
    skillContext.loadPersistedState(userId, [...state.activeNames]);
}
