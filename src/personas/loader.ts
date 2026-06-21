import {readdir, readFile} from "node:fs/promises";
import {join, resolve, sep} from "node:path";
import {parseFrontmatter} from "../common/yaml-utils.js";
import type {LoadedPersona, PersonaFrontmatter} from "./types.js";

export class PersonaLoader {
    async loadAll(personasDir: string): Promise<LoadedPersona[]> {
        const personas: LoadedPersona[] = [];

        let entries: import("node:fs").Dirent[];
        try {
            entries = await readdir(personasDir, {withFileTypes: true});
        } catch {
            console.warn(`[PersonaLoader] Cannot read personas directory: ${personasDir}`);
            return personas;
        }

        for (const entry of entries) {
            if (!entry.isDirectory()) continue;

            const personaFilePath = join(personasDir, entry.name, "PERSONA.md");
            const resolved = resolve(personaFilePath);
            const personasDirResolved = resolve(personasDir);
            if (!resolved.startsWith(personasDirResolved + sep) && resolved !== personasDirResolved) {
                console.warn(`[PersonaLoader] Path traversal blocked: ${entry.name}`);
                continue;
            }

            try {
                const raw = await readFile(personaFilePath, "utf-8");
                const parsed = parseFrontmatter(raw);
                if (!parsed) {
                    console.warn(`[PersonaLoader] Skipping malformed persona: ${personaFilePath}`);
                    continue;
                }
                personas.push({
                    frontmatter: parsed.frontmatter as unknown as PersonaFrontmatter,
                    content: parsed.content,
                    path: personaFilePath,
                });
            } catch {
                console.warn(`[PersonaLoader] Skipping unreadable persona: ${personaFilePath}`);
            }
        }

        return personas;
    }
}
