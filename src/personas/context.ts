import type {LoadedPersona} from "./types.js";
import {personaRegistry} from "./registry.js";
import path from "node:path";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {Environment} from "../common/environment.js";

export type PersistenceHook = (userId: number, personaName: string | null) => void;
export type EnabledPersistenceHook = (userId: number, enabled: boolean) => void | Promise<void>;

export class PersonaContext {
    private activePersonas: Map<number, string> = new Map();
    private enabledPersonas: Map<number, boolean> = new Map();
    private persistenceHook: PersistenceHook | null = null;
    private enabledPersistenceHook: EnabledPersistenceHook | null = null;
    /** Users who have explicitly changed their persona this session.
     *  When set, disk reads are skipped — in-memory state always wins. */
    private manualOverride: Set<number> = new Set();

    setPersistenceHook(hook: PersistenceHook): void {
        this.persistenceHook = hook;
    }

    setEnabledPersistenceHook(hook: EnabledPersistenceHook): void {
        this.enabledPersistenceHook = hook;
    }

    activate(userId: number, personaName: string): void {
        this.activePersonas.set(userId, personaName.toLowerCase());
        this.manualOverride.add(userId);
        if (this.persistenceHook) {
            this.persistenceHook(userId, personaName.toLowerCase());
        }
    }

    deactivate(userId: number): void {
        this.activePersonas.delete(userId);
        this.manualOverride.add(userId);
        if (this.persistenceHook) {
            this.persistenceHook(userId, null);
        }
    }

    getActive(userId: number): string | undefined {
        return this.activePersonas.get(userId);
    }

    isEnabled(userId: number): boolean {
        return Environment.ENABLE_PERSONAS && this.isUserEnabled(userId);
    }

    isUserEnabled(userId: number): boolean {
        return this.enabledPersonas.get(userId) ?? true;
    }

    isEnvironmentEnabled(): boolean {
        return Environment.ENABLE_PERSONAS;
    }

    setEnabled(userId: number, enabled: boolean): void {
        this.enabledPersonas.set(userId, enabled);
        if (this.enabledPersistenceHook) {
            this.enabledPersistenceHook(userId, enabled);
        }
    }

    loadEnabledState(userId: number, enabled: boolean): void {
        this.enabledPersonas.set(userId, enabled);
    }

    /** Returns true if the user has manually activated or deactivated a persona
     *  this session. When true, in-memory state is authoritative and disk
     *  should not be re-read. */
    isManuallyControlled(userId: number): boolean {
        return this.manualOverride.has(userId);
    }

    loadPersistedState(userId: number, personaName: string | null): void {
        if (personaName) {
            this.activePersonas.set(userId, personaName.toLowerCase());
        } else {
            this.activePersonas.delete(userId);
        }
    }

    getActivePersonaContent(userId: number): string {
        if (!this.isEnabled(userId)) return "";
        const name = this.activePersonas.get(userId);
        if (!name) return "";
        const persona = personaRegistry.get(name) ?? personaRegistry.getUserPersona(userId, name);
        if (!persona) return "";
        return `## Active Persona: ${persona.frontmatter.name}\n\n${persona.content}`;
    }
}

export const personaContext = new PersonaContext();

// Persistence helpers
function personaStatePath(userId: number): string {
    return path.join(Environment.DATA_PATH, "memory", String(userId), "active-persona.json");
}

function personaSettingsPath(userId: number): string {
    return path.join(Environment.DATA_PATH, "memory", String(userId), "persona-settings.json");
}

export async function loadActivePersona(userId: number): Promise<string | null> {
    try {
        const raw = await readFile(personaStatePath(userId), "utf-8");
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed === "string" && parsed.length > 0) return parsed;
        return null;
    } catch { return null; }
}

export async function saveActivePersona(userId: number, name: string | null): Promise<void> {
    const filePath = personaStatePath(userId);
    const dir = path.dirname(filePath);
    await mkdir(dir, {recursive: true});
    await writeFile(filePath, JSON.stringify(name), "utf-8");
}

export async function loadPersonaSettings(userId: number): Promise<{enabled: boolean}> {
    try {
        const raw = await readFile(personaSettingsPath(userId), "utf-8");
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && "enabled" in parsed && typeof parsed.enabled === "boolean") {
            return {enabled: parsed.enabled};
        }
        return {enabled: true};
    } catch { return {enabled: true}; }
}

export async function savePersonaSettings(userId: number, settings: {enabled: boolean}): Promise<void> {
    const filePath = personaSettingsPath(userId);
    await mkdir(path.dirname(filePath), {recursive: true});
    await writeFile(filePath, JSON.stringify({enabled: settings.enabled}, null, 2), "utf-8");
}
