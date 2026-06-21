export interface PersonaFrontmatter {
    name: string;
    description: string;
    category?: string;
    bot_prefixes?: string[];
}

export interface LoadedPersona {
    frontmatter: PersonaFrontmatter;
    content: string;
    path: string;
}
