import {
  type Apdu,
  type ApduResponse,
  type Command,
  type CommandResult,
  CommandResultFactory,
  CommandUtils,
} from '@ledgerhq/device-management-kit';
import { type KadenaCommandErrorCode, handleKadenaApduError } from '../errors';

export abstract class BaseKadenaCommand<TResult, TArgs> implements Command<
  TResult,
  TArgs,
  KadenaCommandErrorCode
> {
  public abstract readonly name: string;
  public readonly args: TArgs;

  constructor(args: TArgs) {
    this.args = args;
  }

  public abstract getApdu(): Apdu;

  public parseResponse(
    response: ApduResponse,
  ): CommandResult<TResult, KadenaCommandErrorCode> {
    if (!CommandUtils.isSuccessResponse(response)) {
      return CommandResultFactory({
        error: handleKadenaApduError(response),
      });
    }

    return this.parseData(response.data, response);
  }

  protected abstract parseData(
    data: Uint8Array,
    response: ApduResponse,
  ): CommandResult<TResult, KadenaCommandErrorCode>;
}
