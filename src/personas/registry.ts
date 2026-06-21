import type {LoadedPersona} from "./types.js";
import {PersonaLoader} from "./loader.js";
import {Environment} from "../common/environment.js";
import {parseFrontmatter} from "../common/yaml-utils.js";
import path from "node:path";
import {readdir, readFile} from "node:fs/promises";

export class PersonaRegistry {
    private personas: Map<string, LoadedPersona> = new Map();
    private userPersonas: Map<number, Map<string, LoadedPersona>> = new Map();
    private loader = new PersonaLoader();

    async init(): Promise<void> {
        const dir = path.resolve("personas");
        const personas = await this.loader.loadAll(dir);
        for (const p of personas) {
            this.personas.set(p.frontmatter.name.toLowerCase(), p);
        }
    }

    get(name: string): LoadedPersona | undefined {
        return this.personas.get(name.toLowerCase());
    }

    list(): LoadedPersona[] {
        return [...this.personas.values()];
    }

    // Per-user personas
    addUserPersona(userId: number, persona: LoadedPersona): void {
        let map = this.userPersonas.get(userId);
        if (!map) { map = new Map(); this.userPersonas.set(userId, map); }
        map.set(persona.frontmatter.name.toLowerCase(), persona);
    }

    removeUserPersona(userId: number, name: string): boolean {
        return this.userPersonas.get(userId)?.delete(name.toLowerCase()) ?? false;
    }

    getUserPersona(userId: number, name: string): LoadedPersona | undefined {
        return this.userPersonas.get(userId)?.get(name.toLowerCase());
    }

    getUserPersonas(userId: number): LoadedPersona[] {
        const map = this.userPersonas.get(userId);
        return map ? [...map.values()] : [];
    }

    hasUserPersonas(userId: number): boolean {
        const map = this.userPersonas.get(userId);
        return map !== undefined && map.size > 0;
    }

    async loadUserPersonasFromDisk(userId: number): Promise<void> {
        if (this.hasUserPersonas(userId)) return;
        const dir = path.join(Environment.DATA_PATH, "memory", String(userId), "personas");
        let entries: string[];
        try { entries = await readdir(dir); } catch { return; }
        for (const entry of entries) {
            const entryPath = path.join(dir, entry);
            let filePath: string | null = null;

            try {
                const {stat} = await import("node:fs/promises");
                const entryStat = await stat(entryPath);

                if (entryStat.isDirectory()) {
                    // New format: entry/PERSONA.md
                    const candidate = path.join(entryPath, "PERSONA.md");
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
                const parsed = parseFrontmatter(raw);
                if (!parsed || !parsed.frontmatter.name || !parsed.frontmatter.description) continue;
                this.addUserPersona(userId, {
                    frontmatter: parsed.frontmatter as any,
                    content: parsed.content,
                    path: filePath,
                });
            } catch { /* skip */ }
        }
    }
}

export const personaRegistry = new PersonaRegistry();
