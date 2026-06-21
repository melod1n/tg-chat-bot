import {Environment} from "../common/environment.js";
import {AiProvider} from "../model/ai-provider.js";
import {ProviderSetModelCommand} from "./provider-model-command.js";

export class MistralSetModel extends ProviderSetModelCommand {
    constructor() {
        super({
            provider: AiProvider.MISTRAL,
            title: Environment.commandTitles.mistralSetModel,
            description: Environment.commandDescriptions.mistralSetModel,
        });
    }
}
