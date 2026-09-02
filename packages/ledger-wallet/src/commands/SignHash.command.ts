import {
  type Apdu,
  ApduBuilder,
  type ApduResponse,
  type Command,
  type CommandResult,
  CommandResultFactory,
  CommandUtils,
  InvalidStatusWordError,
} from '@ledgerhq/device-management-kit';
import { CLA_KADENA, INS_SIGN_HASH } from '../constants';
import { type KadenaCommandErrorCode, handleKadenaApduError } from '../errors';
import { serializeBip32Path } from '../path';

export interface SignHashCommandArgs {
  readonly path: string;
  readonly hash: Uint8Array;
}

export class SignHashCommand implements Command<
  Uint8Array,
  SignHashCommandArgs,
  KadenaCommandErrorCode
> {
  public readonly name: string = 'SignHashCommand';
  public readonly args: SignHashCommandArgs;

  constructor(args: SignHashCommandArgs) {
    if (args.hash.length !== 32) {
      throw new Error(
        `Invalid hash length (${args.hash.length} bytes). Expected 32 bytes.`,
      );
    }
    this.args = args;
  }

  public getApdu(): Apdu {
    const pathBuffer: Uint8Array = serializeBip32Path(this.args.path);
    const payload: Uint8Array = new Uint8Array(
      this.args.hash.length + pathBuffer.length,
    );
    payload.set(this.args.hash, 0);
    payload.set(pathBuffer, this.args.hash.length);

    return new ApduBuilder({
      cla: CLA_KADENA,
      ins: INS_SIGN_HASH,
      p1: 0x00,
      p2: 0x00,
    })
      .addBufferToData(payload)
      .build();
  }

  public parseResponse(
    response: ApduResponse,
  ): CommandResult<Uint8Array, KadenaCommandErrorCode> {
    if (!CommandUtils.isSuccessResponse(response)) {
      return CommandResultFactory({
        error: handleKadenaApduError(response),
      });
    }

    const data: Uint8Array = response.data;
    if (data.length !== 64) {
      return CommandResultFactory({
        error: new InvalidStatusWordError(
          `Invalid signature response length (${data.length} bytes). Expected 64 bytes.`,
        ),
      });
    }

    return CommandResultFactory({
      data,
    });
  }
}
