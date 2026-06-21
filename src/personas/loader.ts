import {readdir, readFile} from "node:fs/promises";
import {join, resolve, sep} from "node:path";
import type {LoadedPersona, PersonaFrontmatter} from "./types.js";

function parseFrontmatter(raw: string): {
    frontmatter: PersonaFrontmatter;
    content: string;
} | null {
    const parts = raw.split("---");
    if (parts.length < 3) return null;

    const yamlBlock = parts[1]!;
    const content = parts.slice(2).join("---").trim();
    const frontmatter = parseYaml(yamlBlock);
    if (!frontmatter.name || !frontmatter.description) return null;

    return {frontmatter: frontmatter as PersonaFrontmatter, content};
}

function parseYaml(yaml: string): Partial<PersonaFrontmatter> {
    const result: Partial<PersonaFrontmatter> = {};
    let currentArrayKey: string | null = null;

    for (const line of yaml.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;

        const arrayMatch = /^\s*-\s+(.+)/.exec(line);
        if (arrayMatch && currentArrayKey) {
            const existing = result[currentArrayKey as keyof PersonaFrontmatter];
            if (!Array.isArray(existing)) {
                (result as Record<string, unknown>)[currentArrayKey] = [];
            }
            const arr = result[currentArrayKey as keyof PersonaFrontmatter];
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
                    frontmatter: parsed.frontmatter,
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
