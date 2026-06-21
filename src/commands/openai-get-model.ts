import {Environment} from "../common/environment.js";
import {AiProvider} from "../model/ai-provider.js";
import {ProviderGetModelCommand} from "./provider-model-command.js";

export class OpenAIGetModel extends ProviderGetModelCommand {
    constructor() {
        super({
            provider: AiProvider.OPENAI,
            title: Environment.commandTitles.openAiGetModel,
            description: Environment.commandDescriptions.openAiGetModel,
        });
    }
}
