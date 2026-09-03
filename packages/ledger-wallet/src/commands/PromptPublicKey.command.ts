import {
  GetPublicKeyCommand,
  type GetPublicKeyCommandArgs,
  type GetPublicKeyResult,
} from './GetPublicKey.command';

export type { GetPublicKeyCommandArgs, GetPublicKeyResult };

export class PromptPublicKeyCommand extends GetPublicKeyCommand {
  public override readonly name: string = 'PromptPublicKeyCommand';

  constructor(args: GetPublicKeyCommandArgs) {
    super({ ...args, prompt: true });
  }
}
