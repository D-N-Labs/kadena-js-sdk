import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import {
  CoinType,
  type IAccount,
  type IKeyPair,
  type IPathParams,
  type IScheme,
  SchemeAlgorithm,
  type SchemeId,
} from '@dn-labs/kadena-types/wallet';
import {
  base64UrlEncodeArr,
  binToHex,
  hexToBin,
  signHash,
  verifySig,
} from '@dn-labs/kadena-utils/crypto';
import { HDKey } from 'micro-key-producer/slip10.js';
import { Account } from '../../Account';
import { KADENA_PREFIX } from './kadena.constants';

export class KadenaSlip10Scheme implements IScheme {
  public readonly id: SchemeId = 'kadena-slip10';
  public readonly coinType: CoinType = CoinType.Kadena;
  public readonly algorithm: SchemeAlgorithm = SchemeAlgorithm.Ed25519;

  public buildPath({ index }: IPathParams): string {
    if (index < 0 || !Number.isInteger(index)) {
      throw new Error(`Invalid child index: ${index}`);
    }
    return `m/44'/${CoinType.Kadena.toString()}'/${index}'`;
  }

  public deriveKeyPair(
    seed: Uint8Array,
    derivationPathOrParams: string | IPathParams,
  ): IKeyPair {
    const path: string =
      typeof derivationPathOrParams === 'string'
        ? derivationPathOrParams
        : this.buildPath(derivationPathOrParams);

    const hdKey: HDKey = HDKey.fromMasterSeed(seed).derive(path, true);

    return {
      publicKey: binToHex(hdKey.publicKeyRaw),
      secretKey: binToHex(hdKey.privateKey),
    };
  }

  public getAccount(seed: Uint8Array, index: number = 0): IAccount {
    const derivationPath: string = this.buildPath({ index });
    const keyPair: IKeyPair = this.deriveKeyPair(seed, derivationPath);

    return new Account(
      keyPair.publicKey,
      `${KADENA_PREFIX}${keyPair.publicKey}`,
      index,
      this,
      keyPair,
    );
  }

  public sign(
    payload: Uint8Array,
    { publicKey, secretKey }: IKeyPair,
  ): Uint8Array {
    const hash: Base64Url = base64UrlEncodeArr(payload);
    const { sig } = signHash(hash, {
      publicKey,
      secretKey,
    });
    if (sig === undefined) {
      throw new Error('Signature is undefined');
    }
    return hexToBin(sig);
  }

  public verify(
    payload: Uint8Array,
    signature: Uint8Array,
    publicKey: Uint8Array,
  ): boolean {
    return verifySig(payload, signature, publicKey);
  }
}
