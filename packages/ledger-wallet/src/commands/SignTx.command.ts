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
import {
  CLA_KADENA,
  INS_SIGN_TX,
  P1_FIRST_CHUNK,
  P1_LAST_CHUNK,
} from '../constants';
import { type KadenaCommandErrorCode, handleKadenaApduError } from '../errors';
import { serializeBip32Path } from '../path';

export interface SignTxCommandArgs {
  readonly path?: string;
  readonly tx?: Uint8Array | string;
  readonly p1?: number;
  readonly rawChunkPayload?: Uint8Array;
}

export function buildTxPayload(
  path: string,
  tx: Uint8Array | string,
): Uint8Array {
  const pathBuffer: Uint8Array = serializeBip32Path(path);
  const txBytes: Uint8Array =
    typeof tx === 'string' ? new TextEncoder().encode(tx) : tx;

  const lenBuffer: Uint8Array = new Uint8Array(4);
  new DataView(lenBuffer.buffer).setUint32(0, txBytes.length, true);

  const payload: Uint8Array = new Uint8Array(
    4 + txBytes.length + pathBuffer.length,
  );
  payload.set(lenBuffer, 0);
  payload.set(txBytes, 4);
  payload.set(pathBuffer, 4 + txBytes.length);

  return payload;
}

export class SignTxCommand implements Command<
  Uint8Array,
  SignTxCommandArgs,
  KadenaCommandErrorCode
> {
  public readonly name: string = 'SignTxCommand';
  public readonly args: SignTxCommandArgs;

  constructor(args: SignTxCommandArgs) {
    this.args = args;
  }

  public getApdu(): Apdu {
    let payload: Uint8Array;
    if (this.args.rawChunkPayload) {
      payload = this.args.rawChunkPayload;
    } else if (this.args.path && this.args.tx !== undefined) {
      payload = buildTxPayload(this.args.path, this.args.tx);
    } else {
      payload = new Uint8Array(0);
    }

    const p1: number =
      this.args.p1 ?? (payload.length > 0 ? P1_LAST_CHUNK : P1_FIRST_CHUNK);

    return new ApduBuilder({
      cla: CLA_KADENA,
      ins: INS_SIGN_TX,
      p1,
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
