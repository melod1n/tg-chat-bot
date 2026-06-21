import {Environment} from "../common/environment.js";
import {AiProvider} from "../model/ai-provider.js";
import {ProviderGetModelCommand} from "./provider-model-command.js";

export class OllamaGetModel extends ProviderGetModelCommand {
    constructor() {
        super({
            provider: AiProvider.OLLAMA,
            title: Environment.commandTitles.ollamaGetModel,
            description: Environment.commandDescriptions.ollamaGetModel,
        });
    }
}
