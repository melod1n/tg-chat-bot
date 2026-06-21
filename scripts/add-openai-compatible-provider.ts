import {Environment} from "../src/common/environment.js";
import {DatabaseManager} from "../src/db/database-manager.js";
import {AiProvider} from "../src/model/ai-provider.js";

async function main() {
    console.log("Loading environment...");
    Environment.reloadEnv();

    console.log("Initializing database...");
    DatabaseManager.init();
    await DatabaseManager.ready;
    console.log("Database ready.");

    const model = "Gemma4-E2B-Uncensored-HauhauCS-Aggressive-Q4_K_P";
    const baseUrl = "http://pc.lan:8081/v1";
    const apiKey = "sk-dummy";

    const configJson = JSON.stringify({
        targets: {
            chat: { model, baseUrl, apiKey }
        }
    });

    // Find existing OPENAI_COMPATIBLE providers
    const all = await DatabaseManager.getAllAiProviderInstances();
    const existing = all.filter(i => i.providerType === AiProvider.OPENAI_COMPATIBLE);

    if (existing.length > 0) {
        console.log(`Found ${existing.length} existing OPENAI_COMPATIBLE provider(s):`);
        for (const inst of existing) {
            console.log(`  #${inst.id} ${inst.displayName} (enabled: ${inst.enabled})`);
        }
        // Pick the one with highest ID
        const target = existing.reduce((a, b) => a.id > b.id ? a : b);
        console.log(`\nUpdating provider #${target.id}...`);
        await DatabaseManager.updateAiProviderInstance(target.id, {
            displayName: "Gemma4 Local (pc.lan)",
            enabled: true,
            configJson,
        });
        console.log(`Updated provider #${target.id}.`);
    } else {
        console.log("No existing OPENAI_COMPATIBLE provider found. Creating new...");
        const created = await DatabaseManager.createAiProviderInstance({
            providerType: AiProvider.OPENAI_COMPATIBLE,
            displayName: "Gemma4 Local (pc.lan)",
            enabled: true,
            configJson,
        });
        console.log(`Created provider #${created.id}.`);
    }

    console.log("\nDone! configJson:");
    console.log(JSON.stringify(JSON.parse(configJson), null, 2));
    console.log("\nvision/tools/audio/documents will inherit model/baseUrl/apiKey from chat.");
}

main().catch(err => {
    console.error("Failed:", err);
    process.exit(1);
});
