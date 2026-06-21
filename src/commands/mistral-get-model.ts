import {Environment} from "../common/environment.js";
import {AiProvider} from "../model/ai-provider.js";
import {ProviderGetModelCommand} from "./provider-model-command.js";

export class MistralGetModel extends ProviderGetModelCommand {
    constructor() {
        super({
            provider: AiProvider.MISTRAL,
            title: Environment.commandTitles.mistralGetModel,
            description: Environment.commandDescriptions.mistralGetModel,
        });
    }
}
