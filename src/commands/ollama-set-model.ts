import {Environment} from "../common/environment.js";
import {AiProvider} from "../model/ai-provider.js";
import {ProviderSetModelCommand} from "./provider-model-command.js";

export class OllamaSetModel extends ProviderSetModelCommand {
    constructor() {
        super({
            provider: AiProvider.OLLAMA,
            title: Environment.commandTitles.ollamaSetModel,
            description: Environment.commandDescriptions.ollamaSetModel,
        });
    }
}
