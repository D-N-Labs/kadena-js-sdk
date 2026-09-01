import type { Base64Url, HexString } from '@dn-labs/kadena-types/encoding';
import {
  CoinType,
  type IAccount,
  type IHDWalletScheme,
  type IKeyPair,
  type IPathParams,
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

const KADENA_SLIP10_PATH_REGEX = /^m\/44['h]?\/626['h]?\/(0|[1-9]\d*)['h]?$/i;
const MAX_HARDENED_INDEX = 2147483647;

export class KadenaSlip10Scheme implements IHDWalletScheme {
  public readonly id: SchemeId = 'kadena-slip10';
  public readonly coinType: CoinType = CoinType.Kadena;
  public readonly algorithm: SchemeAlgorithm = SchemeAlgorithm.Ed25519;

  public getAddress(publicKey: HexString): string {
    return `${KADENA_PREFIX}${publicKey}`;
  }

  public buildPath({ index }: IPathParams): string {
    if (index < 0 || !Number.isInteger(index) || index > MAX_HARDENED_INDEX) {
      throw new Error(`Invalid child index: ${index}`);
    }
    return `m/44'/${CoinType.Kadena.toString()}'/${index}'`;
  }

  public validatePath(path: string): boolean {
    const match: RegExpExecArray | null = KADENA_SLIP10_PATH_REGEX.exec(path);
    if (!match) {
      return false;
    }
    const index: number = Number(match[1]);
    return (
      Number.isSafeInteger(index) &&
      index >= 0 &&
      index <= MAX_HARDENED_INDEX &&
      match[1] === index.toString()
    );
  }

  public deriveKeyPair(
    seed: Uint8Array,
    derivationPathOrParams: string | IPathParams,
  ): IKeyPair {
    let path: string;
    if (typeof derivationPathOrParams === 'string') {
      path = derivationPathOrParams;
    } else {
      path = this.buildPath(derivationPathOrParams);
    }

    if (!this.validatePath(path)) {
      throw new Error(
        `Invalid Kadena SLIP-10 derivation path: "${path}". ` +
          `Expected format: m/44'/626'/<index>'.`,
      );
    }

    const hdKey: HDKey = HDKey.fromMasterSeed(seed).derive(path, true);

    return {
      publicKey: binToHex(hdKey.publicKeyRaw),
      secretKey: binToHex(hdKey.privateKey),
    };
  }

  public getAccount(seed: Uint8Array, index: number = 0): IAccount {
    const derivationPath: string = this.buildPath({ index });
    const keyPair: IKeyPair = this.deriveKeyPair(seed, derivationPath);

    return Account.builder()
      .setPublicKey(keyPair.publicKey)
      .setIndex(index)
      .setScheme(this)
      .setKeyPair(keyPair)
      .build();
  }

  public sign(
    payload: Uint8Array | string,
    { publicKey, secretKey }: IKeyPair,
  ): Uint8Array {
    if (!secretKey) {
      throw new Error(
        'Cannot sign payload: secretKey is missing from keypair.',
      );
    }
    const payloadBytes: Uint8Array =
      typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
    const hash: Base64Url = base64UrlEncodeArr(payloadBytes);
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
    payload: Uint8Array | string,
    signature: Uint8Array,
    publicKey: Uint8Array,
  ): boolean {
    const payloadBytes: Uint8Array =
      typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
    return verifySig(payloadBytes, signature, publicKey);
  }
}
