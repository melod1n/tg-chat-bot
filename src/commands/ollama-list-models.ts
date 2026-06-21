import {Environment} from "../common/environment.js";
import {AiProvider} from "../model/ai-provider.js";
import {ProviderListModelsCommand} from "./provider-model-command.js";

export class OllamaListModels extends ProviderListModelsCommand {
    constructor() {
        super({
            provider: AiProvider.OLLAMA,
            title: Environment.commandTitles.ollamaListModels,
            description: Environment.commandDescriptions.ollamaListModels,
        });
    }
}
