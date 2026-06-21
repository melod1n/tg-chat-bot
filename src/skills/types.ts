export interface SkillFrontmatter {
    name: string;
    description: string;
    triggers?: string[];
    tools?: string[];
    category?: string;
}

export interface LoadedSkill {
    frontmatter: SkillFrontmatter;
    content: string;
    path: string;
    tools: string[];
}

export interface ActiveSkill {
    skillName: string;
    activatedAt: number;
    activatedBy: "user" | "auto";
}

export interface SkillSearchResult {
    skill: LoadedSkill;
    score: number;
}
