import {Environment} from "../common/environment.js";
import {AiProvider} from "../model/ai-provider.js";
import {ProviderListModelsCommand} from "./provider-model-command.js";

export class OpenAIListModels extends ProviderListModelsCommand {
    constructor() {
        super({
            provider: AiProvider.OPENAI,
            title: Environment.commandTitles.openAiListModels,
            description: Environment.commandDescriptions.openAiListModels,
        });
    }
}
