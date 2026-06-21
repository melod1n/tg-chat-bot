import {Environment} from "../common/environment.js";
import {AiProvider} from "../model/ai-provider.js";
import {ProviderListModelsCommand} from "./provider-model-command.js";

export class MistralListModels extends ProviderListModelsCommand {
    constructor() {
        super({
            provider: AiProvider.MISTRAL,
            title: Environment.commandTitles.mistralListModels,
            description: Environment.commandDescriptions.mistralListModels,
        });
    }
}
