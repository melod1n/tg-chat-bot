import type {LoadedPersona} from "./types.js";
import {personaRegistry} from "./registry.js";
import path from "node:path";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {Environment} from "../common/environment.js";

export type PersistenceHook = (userId: number, personaName: string | null) => void;

export class PersonaContext {
    private activePersonas: Map<number, string> = new Map();
    private persistenceHook: PersistenceHook | null = null;
    /** Users who have explicitly changed their persona this session.
     *  When set, disk reads are skipped — in-memory state always wins. */
    private manualOverride: Set<number> = new Set();

    setPersistenceHook(hook: PersistenceHook): void {
        this.persistenceHook = hook;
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
