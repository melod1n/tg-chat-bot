/**
 * Parse a simple YAML block (key: value pairs + array items with -)
 * Returns a Record<string, unknown> where arrays are parsed correctly.
 */
export function parseYamlBlock(yaml: string): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    let currentArrayKey: string | null = null;

    for (const line of yaml.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;

        // Array item: "- value" under a current array key
        const arrayMatch = /^\s*-\s+(.+)/.exec(line);
        if (arrayMatch && currentArrayKey) {
            if (!Array.isArray(result[currentArrayKey])) {
                result[currentArrayKey] = [];
            }
            (result[currentArrayKey] as unknown[]).push(arrayMatch[1]!.trim());
            continue;
        }

        currentArrayKey = null;

        // Key-value: "key: value" or "key:" (empty value = array start)
        const kv = /^([a-zA-Z_]+)\s*:\s*(.*)/.exec(trimmed);
        if (kv) {
            const key = kv[1]!;
            const value = kv[2]!.trim();
            result[key] = value || [];
            if (!value) currentArrayKey = key;
        }
    }

    return result;
}

/**
 * Parse a markdown file with YAML frontmatter (delimited by ---).
 * Returns the parsed frontmatter object and the body content after frontmatter.
 * Returns null if the file doesn't have valid frontmatter.
 */
export function parseFrontmatter(raw: string): { frontmatter: Record<string, unknown>; content: string } | null {
    const parts = raw.split("---");
    if (parts.length < 3) return null;
    const yamlBlock = parts[1]!;
    const content = parts.slice(2).join("---").trim();
    const frontmatter = parseYamlBlock(yamlBlock);
    return { frontmatter, content };
}
