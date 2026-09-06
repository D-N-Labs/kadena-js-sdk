import type { Base64Url, HexString } from '@dn-labs/kadena-types/encoding';
import {
  SignatureAlgorithm,
  type IEd25519KeyPair,
} from '@dn-labs/kadena-types/signing';
import {
  base64UrlEncodeArr,
  binToHex,
  hexToBin,
  signHash,
  verifySig,
} from '@dn-labs/kadena-utils/crypto';
import {
  CoinType,
  createHdAccount,
  KADENA_ADDRESS_PREFIX,
  KADENA_KIP0026_PATH_REGEX,
  MAX_HARDENED_INDEX,
  type IBip44PathParams,
  type IHdAccount,
  type IHDWalletScheme,
  type SchemeId,
} from '@dn-labs/wallet-sdk';
import { HDKey } from 'micro-key-producer/slip10.js';

export class KadenaSlip10Scheme implements IHDWalletScheme<
  SignatureAlgorithm.Ed25519,
  IBip44PathParams
> {
  public readonly id: SchemeId = 'kadena-slip10';
  public readonly coinType: CoinType = CoinType.Kadena;
  public readonly algorithm: SignatureAlgorithm.Ed25519 =
    SignatureAlgorithm.Ed25519;

  public getAddress(publicKey: HexString): string {
    return `${KADENA_ADDRESS_PREFIX}${publicKey}`;
  }

  public buildPath({ index }: IBip44PathParams): string {
    if (index < 0 || !Number.isInteger(index) || index > MAX_HARDENED_INDEX) {
      throw new Error(`Invalid child index: ${index}`);
    }
    return `m/44'/${CoinType.Kadena.toString()}'/${index}'`;
  }

  public validatePath(path: string): boolean {
    const match: RegExpExecArray | null = KADENA_KIP0026_PATH_REGEX.exec(path);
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
    derivationPathOrParams: string | IBip44PathParams,
  ): IEd25519KeyPair {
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
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: binToHex(hdKey.publicKeyRaw),
      secretKey: binToHex(hdKey.privateKey),
    };
  }

  public getAccount(seed: Uint8Array, index: number = 0): IHdAccount {
    const derivationPath: string = this.buildPath({ index });
    const keyPair: IEd25519KeyPair = this.deriveKeyPair(seed, derivationPath);

    return createHdAccount({
      publicKey: keyPair.publicKey,
      index,
      scheme: this,
      keyPair,
    });
  }

  public sign(
    payload: Uint8Array | string,
    keypair: IEd25519KeyPair,
  ): Uint8Array {
    const payloadBytes: Uint8Array =
      typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
    const hash: Base64Url = base64UrlEncodeArr(payloadBytes);
    const { sig } = signHash(hash, keypair);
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
