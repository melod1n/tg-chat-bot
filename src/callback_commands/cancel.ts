import {CallbackCommand} from "../base/callback-command.js";
import {Environment} from "../common/environment.js";

export class Cancel extends CallbackCommand {

    override text = Environment.cancelText;
    override data = "";

    constructor(text?: string, data?: string) {
        super();

        this.text = text ?? this.text;
        this.data = data ?? this.data;
    }

    static withData(data?: string): Cancel {
        return new Cancel(undefined, data);
    }

    override async execute(): Promise<void> {
        return Promise.resolve();
    }
}
