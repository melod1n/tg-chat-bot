import {Environment} from "../common/environment.js";
import {AiProvider} from "../model/ai-provider.js";
import {ProviderSetModelCommand} from "./provider-model-command.js";

export class OpenAISetModel extends ProviderSetModelCommand {
    constructor() {
        super({
            provider: AiProvider.OPENAI,
            title: Environment.commandTitles.openAiSetModel,
            description: Environment.commandDescriptions.openAiSetModel,
        });
    }
}
