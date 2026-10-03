import type { HexString } from '@dn-labs/kadena-types/encoding';
import { binToHex } from '@dn-labs/kadena-utils/crypto';
import {
  type Apdu,
  ApduBuilder,
  type ApduResponse,
  type CommandResult,
  CommandResultFactory,
  InvalidStatusWordError,
} from '@ledgerhq/device-management-kit';
import {
  CLA_KADENA,
  INS_GET_PUBLIC_KEY,
  INS_PROMPT_PUBLIC_KEY,
} from '../constants';
import type { KadenaCommandErrorCode } from '../errors';
import { serializeBip32Path } from '../path';
import { BaseKadenaCommand } from './BaseKadena.command';

export interface GetPublicKeyCommandArgs {
  readonly path: string;
  readonly prompt?: boolean;
}

export interface GetPublicKeyResult {
  readonly publicKey: HexString;
  readonly address: string;
}

export class GetPublicKeyCommand extends BaseKadenaCommand<
  GetPublicKeyResult,
  GetPublicKeyCommandArgs
> {
  public readonly name: string = 'GetPublicKeyCommand';

  public getApdu(): Apdu {
    const pathBuffer: Uint8Array = serializeBip32Path(this.args.path);
    const ins: number = this.args.prompt
      ? INS_PROMPT_PUBLIC_KEY
      : INS_GET_PUBLIC_KEY;

    return new ApduBuilder({
      cla: CLA_KADENA,
      ins,
      p1: 0x00,
      p2: 0x00,
    })
      .addBufferToData(pathBuffer)
      .build();
  }

  protected parseData(
    data: Uint8Array,
    _response: ApduResponse,
  ): CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> {
    let rawPublicKey: Uint8Array;
    let address: string;

    if (data.length >= 33 && data[0] === 32) {
      const keySize: number = data[0]!;
      rawPublicKey = data.subarray(1, 1 + keySize);
      if (data.length > 1 + keySize) {
        const addressSize: number = data[1 + keySize]!;
        const addressBytes: Uint8Array = data.subarray(
          2 + keySize,
          2 + keySize + addressSize,
        );
        address = new TextDecoder().decode(addressBytes);
      } else {
        address = `k:${binToHex(rawPublicKey)}`;
      }
    } else if (data.length >= 32) {
      rawPublicKey = data.subarray(0, 32);
      address = `k:${binToHex(rawPublicKey)}`;
    } else {
      return CommandResultFactory({
        error: new InvalidStatusWordError(
          `Invalid public key response length (${data.length} bytes). Expected at least 32 bytes.`,
        ),
      });
    }

    return CommandResultFactory({
      data: {
        publicKey: binToHex(rawPublicKey),
        address,
      },
    });
  }
}
