import type {ActiveSkill} from "./types.js";
import type {SkillRegistry} from "./registry.js";

type PersistenceHook = (userId: number, activeNames: Set<string>) => void;

export class SkillContext {
    private activeSkills = new Map<number, ActiveSkill[]>();
    private injectedContexts = new Set<string>();
    private environmentGates = new Map<string, () => boolean>();
    private persistenceHook?: PersistenceHook;
    /** Users who have explicitly changed their skills this session.
     *  When set, disk reads are skipped — in-memory state always wins. */
    private manualOverride: Set<number> = new Set();

    registerEnvironmentGate(skillName: string, condition: () => boolean): void {
        this.environmentGates.set(skillName.toLowerCase(), condition);
    }

    getEnvironmentGate(skillName: string): (() => boolean) | undefined {
        return this.environmentGates.get(skillName.toLowerCase());
    }

    setPersistenceHook(hook: PersistenceHook): void {
        this.persistenceHook = hook;
    }

    activate(userId: number, skillName: string, activatedBy: "user" | "auto"): void {
        const normalizedName = skillName.toLowerCase();
        let skills = this.activeSkills.get(userId) ?? [];
        const existing = skills.find(s => s.skillName === normalizedName);

        if (existing) {
            existing.activatedAt = Date.now();
            existing.activatedBy = activatedBy;
            this.notifyPersistence(userId);
            return;
        }

        skills.push({
            skillName: normalizedName,
            activatedAt: Date.now(),
            activatedBy,
        });

        this.activeSkills.set(userId, skills);
        this.notifyPersistence(userId);
        this.manualOverride.add(userId);
    }

    deactivate(userId: number, skillName?: string): void {
        this.manualOverride.add(userId);
        if (!skillName) {
            this.activeSkills.delete(userId);
            this.notifyPersistence(userId);
            return;
        }

        const skills = this.activeSkills.get(userId);
        if (!skills) return;

        const lowerName = skillName.toLowerCase();
        const filtered = skills.filter(s => s.skillName !== lowerName);
        if (filtered.length > 0) {
            this.activeSkills.set(userId, filtered);
        } else {
            this.activeSkills.delete(userId);
        }
        this.notifyPersistence(userId);
    }

    getActive(userId: number): ActiveSkill[] {
        return this.activeSkills.get(userId) ?? [];
    }

    /** Bulk-load persisted state without triggering the persistence hook. */
    loadPersistedState(userId: number, skillNames: string[]): void {
        const lowerNames = skillNames.map(s => s.toLowerCase());
        const skills: ActiveSkill[] = lowerNames.map(name => ({
            skillName: name,
            activatedAt: Date.now(),
            activatedBy: "auto" as const,
        }));
        if (skills.length > 0) {
            this.activeSkills.set(userId, skills);
        } else {
            this.activeSkills.delete(userId);
        }
    }

    isActive(userId: number, skillName: string): boolean {
        const skills = this.activeSkills.get(userId);
        if (!skills) return false;
        const lowerName = skillName.toLowerCase();
        return skills.some(s => s.skillName === lowerName);
    }

    /** Returns true if the user has manually activated or deactivated a skill
     *  this session. When true, in-memory state is authoritative and disk
     *  should not be re-read. */
    isManuallyControlled(userId: number): boolean {
        return this.manualOverride.has(userId);
    }

    getActiveSkillContent(userId: number, registry: SkillRegistry, skillNames?: Iterable<string>): string {
        const skills = this.activeSkills.get(userId);
        const selectedNames = skillNames
            ? new Set([...skillNames].map(name => name.toLowerCase()))
            : undefined;
        const parts: string[] = [];

        if (skills && skills.length > 0) {
            for (const active of skills) {
                if (selectedNames && !selectedNames.has(active.skillName)) continue;

                const loaded = registry.get(active.skillName) ?? registry.getUserSkill(userId, active.skillName);
                if (!loaded) continue;

                const gate = this.environmentGates.get(active.skillName);
                if (gate && !gate()) continue;

                parts.push(`## Active Skill: ${loaded.frontmatter.name}`);
                parts.push(loaded.content);
            }
        }

        return parts.join("\n\n");
    }

    markInjected(userId: number, chatId: number): void {
        this.injectedContexts.add(`${userId}:${chatId}`);
    }

    isInjected(userId: number, chatId: number): boolean {
        return this.injectedContexts.has(`${userId}:${chatId}`);
    }

    clearInjected(userId: number, chatId: number): void {
        this.injectedContexts.delete(`${userId}:${chatId}`);
    }

    private notifyPersistence(userId: number): void {
        if (!this.persistenceHook) return;
        const skills = this.activeSkills.get(userId);
        const names = new Set(skills ? skills.map(s => s.skillName) : []);
        this.persistenceHook(userId, names);
    }
}

export const skillContext = new SkillContext();
export type { PersistenceHook };
