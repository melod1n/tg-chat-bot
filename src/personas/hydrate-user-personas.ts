import {personaContext, loadActivePersona, loadPersonaSettings, saveActivePersona} from "./context.js";
import {personaRegistry} from "./registry.js";

export async function hydrateUserPersonas(userId: number): Promise<void> {
    await personaRegistry.loadUserPersonasFromDisk(userId);

    const settings = await loadPersonaSettings(userId);
    personaContext.loadEnabledState(userId, settings.enabled);

    // If user has manually changed their persona this session,
    // don't overwrite in-memory state with (possibly stale) disk data
    if (personaContext.isManuallyControlled(userId)) return;

    const activeName = await loadActivePersona(userId);
    if (!activeName) return;

    // Validate the active persona still exists
    if (personaRegistry.get(activeName) || personaRegistry.getUserPersona(userId, activeName)) {
        personaContext.loadPersistedState(userId, activeName);
    } else {
        // Clean up stale reference
        saveActivePersona(userId, null).catch(() => {});
    }
}
