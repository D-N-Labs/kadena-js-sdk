import {
  type Apdu,
  ApduBuilder,
  type ApduResponse,
  type CommandResult,
  CommandResultFactory,
  InvalidStatusWordError,
} from '@ledgerhq/device-management-kit';
import { CLA_KADENA, INS_SIGN_HASH } from '../constants';
import type { KadenaCommandErrorCode } from '../errors';
import { serializeBip32Path } from '../path';
import { BaseKadenaCommand } from './BaseKadena.command';

export interface SignHashCommandArgs {
  readonly path: string;
  readonly hash: Uint8Array;
}

export class SignHashCommand extends BaseKadenaCommand<
  Uint8Array,
  SignHashCommandArgs
> {
  public readonly name: string = 'SignHashCommand';

  constructor(args: SignHashCommandArgs) {
    if (args.hash.length !== 32) {
      throw new Error(
        `Invalid hash length (${args.hash.length} bytes). Expected 32 bytes.`,
      );
    }
    super(args);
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

  protected parseData(
    data: Uint8Array,
    _response: ApduResponse,
  ): CommandResult<Uint8Array, KadenaCommandErrorCode> {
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
