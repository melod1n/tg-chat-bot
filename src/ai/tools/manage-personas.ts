import type {AiJsonObject, AiJsonValue, AiTool} from "../tool-types.js";
import {personaRegistry} from "../../personas/registry.js";
import {personaContext, saveActivePersona} from "../../personas/context.js";
import path from "node:path";
import {mkdir, writeFile, unlink} from "node:fs/promises";
import {Environment} from "../../common/environment.js";

export const MANAGE_PERSONAS_TOOL = {
    type: "function" as const,
    function: {
        name: "manage_personas",
        description: "Manage AI personas. Actions: list (list all), activate (activate by name), deactivate (deactivate current), enable/disable/toggle_enabled (global persona toggle), get (current persona), create (name, description, content), update (name, content), delete (name)",
        parameters: {
            type: "object",
            properties: {
                action: {
                    type: "string",
                    enum: ["list", "activate", "deactivate", "enable", "disable", "toggle_enabled", "get", "create", "update", "delete"],
                },
                name: {type: "string", description: "Persona name"},
                description: {type: "string", description: "Persona description (for create)"},
                content: {type: "string", description: "Persona markdown content (for create/update)"},
                bot_prefixes: {
                    type: "array",
                    items: {type: "string"},
                    description: "Bot command prefixes that activate this persona (e.g., ['!', '/'])",
                },
            },
            required: ["action"],
        },
    },
} satisfies AiTool;

async function userPersonasDir(userId: number): Promise<string> {
    const dir = path.join(Environment.DATA_PATH, "memory", String(userId), "personas");
    await mkdir(dir, {recursive: true});
    return dir;
}

function buildPersonaMd(name: string, description: string, botPrefixes: string[] | undefined, content: string): string {
    let header = `---\nname: ${name}\ndescription: ${description}\ncategory: 👤 Personal`;
    if (botPrefixes && botPrefixes.length > 0) {
        header += "\nbot_prefixes:";
        for (const p of botPrefixes) {
            header += `\n  - ${p}`;
        }
    }
    header += `\n---\n\n${content}`;
    return header;
}

export async function managePersonas(args?: AiJsonObject): Promise<AiJsonValue> {
    const action = String(args?.action ?? "list");
    const name = typeof args?.name === "string" ? args.name.trim() : "";
    const description = typeof args?.description === "string" ? args.description.trim() : "";
    const content = typeof args?.content === "string" ? args.content.trim() : "";
    const botPrefixes: string[] | undefined = Array.isArray(args?.bot_prefixes)
        ? (args!.bot_prefixes as unknown[]).map(p => String(p).trim()).filter(Boolean)
        : undefined;
    const userId = typeof args?.userId === "number" ? args.userId : undefined;

    switch (action) {
        case "list": {
            const system = personaRegistry.list();
            const user = userId ? personaRegistry.getUserPersonas(userId) : [];
            const active = userId ? personaContext.getActive(userId) : undefined;
            const enabled = userId ? personaContext.isEnabled(userId) : true;
            return {
                active: active ?? null,
                effectiveActive: enabled ? active ?? null : null,
                enabled,
                environmentEnabled: Environment.ENABLE_PERSONAS,
                system: system.map(p => ({name: p.frontmatter.name, description: p.frontmatter.description})),
                user: user.map(p => ({name: p.frontmatter.name, description: p.frontmatter.description})),
            };
        }
        case "activate": {
            if (!userId) return {error: "userId required"};
            if (!name) return {error: "name required"};
            const persona = personaRegistry.get(name) ?? personaRegistry.getUserPersona(userId, name);
            if (!persona) return {error: `Persona not found: ${name}`};
            personaContext.activate(userId, name);
            saveActivePersona(userId, name).catch(() => {});
            const enabled = personaContext.isEnabled(userId);
            return {
                activated: name,
                enabled,
                environmentEnabled: Environment.ENABLE_PERSONAS,
                effectiveActive: enabled ? name : null,
            };
        }
        case "deactivate": {
            if (!userId) return {error: "userId required"};
            personaContext.deactivate(userId);
            saveActivePersona(userId, null).catch(() => {});
            return {deactivated: true, environmentEnabled: Environment.ENABLE_PERSONAS};
        }
        case "enable": {
            if (!userId) return {error: "userId required"};
            if (!Environment.ENABLE_PERSONAS) {
                return {enabled: false, environmentEnabled: false, error: "Personas are disabled by environment"};
            }
            personaContext.setEnabled(userId, true);
            return {enabled: true, environmentEnabled: true, active: personaContext.getActive(userId) ?? null};
        }
        case "disable": {
            if (!userId) return {error: "userId required"};
            personaContext.setEnabled(userId, false);
            return {enabled: false, environmentEnabled: Environment.ENABLE_PERSONAS, active: personaContext.getActive(userId) ?? null};
        }
        case "toggle_enabled": {
            if (!userId) return {error: "userId required"};
            if (!Environment.ENABLE_PERSONAS) {
                return {enabled: false, environmentEnabled: false, error: "Personas are disabled by environment"};
            }
            const enabled = !personaContext.isUserEnabled(userId);
            personaContext.setEnabled(userId, enabled);
            return {enabled, environmentEnabled: true, active: personaContext.getActive(userId) ?? null};
        }
        case "get": {
            if (!userId) return {error: "userId required"};
            const activeName = personaContext.getActive(userId);
            const enabled = personaContext.isEnabled(userId);
            if (!activeName) return {active: null, enabled, environmentEnabled: Environment.ENABLE_PERSONAS};
            const persona = personaRegistry.get(activeName) ?? personaRegistry.getUserPersona(userId, activeName);
            if (!persona) return {active: null, enabled, environmentEnabled: Environment.ENABLE_PERSONAS};
            return {
                active: activeName,
                effectiveActive: enabled ? activeName : null,
                enabled,
                environmentEnabled: Environment.ENABLE_PERSONAS,
                description: persona.frontmatter.description,
                content: persona.content,
            };
        }
        case "create": {
            if (!userId) return {error: "userId required"};
            if (!name || !description) return {error: "name and description required"};

            // Check for duplicates
            if (personaRegistry.getUserPersona(userId, name)) return {error: `A personal persona named '${name}' already exists`};
            if (personaRegistry.get(name)) return {error: `A system persona named '${name}' already exists`};

            const dir = await userPersonasDir(userId);
            const slug = name.toLowerCase().replace(/[^a-z0-9-]/g, "-");
            const personaDir = path.join(dir, slug);
            const md = buildPersonaMd(name, description, botPrefixes, content || `# ${name}\n\n${description}`);
            await mkdir(personaDir, {recursive: true});
            await writeFile(path.join(personaDir, "PERSONA.md"), md, "utf-8");
            personaRegistry.addUserPersona(userId, {
                frontmatter: {name, description, category: "👤 Personal", ...(botPrefixes && botPrefixes.length > 0 ? {bot_prefixes: botPrefixes} : {})},
                content: content || `# ${name}\n\n${description}`,
                path: path.join(personaDir, "PERSONA.md"),
            });
            return {created: name};
        }
        case "update": {
            if (!userId) return {error: "userId required"};
            if (!name) return {error: "name required"};
            const existing = personaRegistry.getUserPersona(userId, name);
            if (!existing) return {error: `Persona not found: ${name}`};
            const dir = await userPersonasDir(userId);
            // If existing was loaded from old flat .md file, write to new folder-based path
            const isOldFormat = !existing.path.includes("PERSONA.md");
            const filePath = isOldFormat
                ? path.join(dir, name.toLowerCase().replace(/[^a-z0-9-]/g, "-"), "PERSONA.md")
                : existing.path;
            await mkdir(path.dirname(filePath), { recursive: true });
            const md = buildPersonaMd(name, existing.frontmatter.description, botPrefixes ?? existing.frontmatter.bot_prefixes, content || existing.content);
            await writeFile(filePath, md, "utf-8");
            personaRegistry.addUserPersona(userId, {
                frontmatter: {...existing.frontmatter, ...(botPrefixes && botPrefixes.length > 0 ? {bot_prefixes: botPrefixes} : {})},
                content: content || existing.content,
                path: filePath,
            });
            return {updated: name};
        }
        case "delete": {
            if (!userId) return {error: "userId required"};
            if (!name) return {error: "name required"};
            const existing = personaRegistry.getUserPersona(userId, name);
            if (!existing) return {error: `Persona not found: ${name}`};
            try { await unlink(existing.path); } catch { /* ignore */ }
            personaRegistry.removeUserPersona(userId, name);
            if (personaContext.getActive(userId) === name.toLowerCase()) {
                personaContext.deactivate(userId);
                saveActivePersona(userId, null).catch(() => {});
            }
            return {deleted: name};
        }
        default:
            return {error: `Unknown action: ${action}`};
    }
}

export const managePersonasToolPrompt = "Use manage_personas to list, activate, deactivate, create, update, or delete AI personas.";
