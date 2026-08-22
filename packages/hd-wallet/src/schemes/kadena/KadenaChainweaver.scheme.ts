import {
  CoinType,
  SchemeAlgorithm,
  type IAccount,
  type IKeyPair,
  type IPathParams,
  type IScheme,
  type SchemeId,
} from '@dn-labs/kadena-types/wallet';
import { binToHex, hexToBin, verifySig } from '@dn-labs/kadena-utils/crypto';
import { ed25519 } from '@noble/curves/ed25519.js';
import { hmac } from '@noble/hashes/hmac';
import { sha512 } from '@noble/hashes/sha2';
import { Account } from '../../Account';
import { KADENA_PREFIX } from './kadena.constants';

const HARDENED_OFFSET = 0x80000000;
const ED25519_ORDER: bigint = ed25519.Point.Fn.ORDER;

const bytesToNumberLE = (bytes: Uint8Array): bigint => {
  let n: bigint = 0n;
  for (let i = 0; i < bytes.length; i++) {
    n |= BigInt(bytes[i]) << (BigInt(i) * 8n);
  }
  return n;
};

const numberToBytesLE = (num: bigint, length: number): Uint8Array => {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    bytes[i] = Number((num >> (BigInt(i) * 8n)) & 0xffn);
  }
  return bytes;
};

interface IExtendedRootKey {
  eL: Uint8Array;
  eR: Uint8Array;
  chainCode: Uint8Array;
}

export class KadenaChainweaverScheme implements IScheme {
  public readonly id: SchemeId = 'kadena-chainweaver';
  public readonly coinType: CoinType = CoinType.Kadena;
  public readonly algorithm: SchemeAlgorithm = SchemeAlgorithm.Bip32Ed25519;

  public buildPath({ index }: IPathParams): string {
    if (index < 0 || !Number.isInteger(index)) {
      throw new Error(`Invalid child index: ${index}`);
    }
    return `${index}`;
  }

  private extractIndex(pathOrParams: string | IPathParams): number {
    if (typeof pathOrParams === 'object' && pathOrParams !== null) {
      if (pathOrParams.index < 0 || !Number.isInteger(pathOrParams.index)) {
        throw new Error(`Invalid child index: ${pathOrParams.index}`);
      }
      return pathOrParams.index;
    }

    const trimmed: string = pathOrParams?.trim();
    if (trimmed === undefined) {
      throw new Error(
        `Invalid derivation path or index for Chainweaver: ${pathOrParams}`,
      );
    }
    if (/-\d+/.test(trimmed)) {
      throw new Error(`Invalid child index: ${pathOrParams}`);
    }

    const matches = trimmed.match(/(\d+)'?$/);
    if (matches && matches[1]) {
      return parseInt(matches[1], 10);
    }

    throw new Error(
      `Invalid derivation path or index for Chainweaver: ${pathOrParams}`,
    );
  }

  private deriveRootKey(seed: Uint8Array): IExtendedRootKey {
    for (let i = 1; i <= 1000; i++) {
      const msg: Uint8Array = new TextEncoder().encode(`Root Seed Chain ${i}`);
      const digest: Uint8Array = hmac(sha512, seed, msg);
      const tempSeed: Uint8Array = digest.slice(0, 32);
      const chainCode: Uint8Array = digest.slice(32, 64);

      const h: Uint8Array = sha512(tempSeed);
      const eL: Uint8Array = new Uint8Array(h.slice(0, 32));
      const eR: Uint8Array = new Uint8Array(h.slice(32, 64));

      // Clamping
      eL[0] &= 248;
      eL[31] &= 31;
      eL[31] |= 64;

      // Third-highest bit of byte 31 must be 0 (0b00100000 = 0x20)
      if ((eL[31] & 0x20) !== 0) {
        continue;
      }

      return {
        eL,
        eR,
        chainCode,
      };
    }
    throw new Error('Secret key generation from seed looped forever');
  }

  public deriveKeyPair(
    seed: Uint8Array,
    derivationPathOrParams: string | IPathParams,
  ): IKeyPair {
    if (seed.length < 16) {
      throw new Error('Seed is too short for derivation.');
    }

    const index: number = this.extractIndex(derivationPathOrParams);
    const rootKey: IExtendedRootKey = this.deriveRootKey(seed);

    const hardenedIndex: number = HARDENED_OFFSET + index;

    const data = new Uint8Array(1 + 64 + 4);
    data.set(rootKey.eL, 1);
    data.set(rootKey.eR, 1 + 32);
    new DataView(data.buffer).setUint32(1 + 64, hardenedIndex, true);

    data[0] = 0x00;
    const Z: Uint8Array = hmac(sha512, rootKey.chainCode, data);

    data[0] = 0x01;
    const I: Uint8Array = hmac(sha512, rootKey.chainCode, data);

    const childChainCode: Uint8Array = I.slice(32, 64);
    const ZL: Uint8Array = Z.slice(0, 32);
    const ZR: Uint8Array = Z.slice(32, 64);

    const zl28: bigint = bytesToNumberLE(ZL.slice(0, 28));
    const kl: bigint = bytesToNumberLE(rootKey.eL);
    const child_kl: bigint = kl + zl28 * 8n;
    const child_eL: Uint8Array = numberToBytesLE(child_kl, 32);

    const zr: bigint = bytesToNumberLE(ZR);
    const kr: bigint = bytesToNumberLE(rootKey.eR);
    const child_kr: bigint = (kr + zr) % 2n ** 256n;
    const child_eR: Uint8Array = numberToBytesLE(child_kr, 32);

    const scalar: bigint = child_kl % ED25519_ORDER;
    const pubKey: Uint8Array = ed25519.Point.BASE.multiply(scalar).toBytes();

    const xprv = new Uint8Array(128);
    xprv.set(child_eL, 0);
    xprv.set(child_eR, 32);
    xprv.set(pubKey, 64);
    xprv.set(childChainCode, 96);

    return {
      publicKey: binToHex(pubKey),
      secretKey: binToHex(xprv),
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
    const secKeyBin: Uint8Array = hexToBin(secretKey);
    if (secKeyBin.length < 64) {
      throw new Error(
        'BIP32-Ed25519 secret key must be at least 64 bytes (eL || eR).',
      );
    }

    const eL: Uint8Array = secKeyBin.slice(0, 32);
    const eR: Uint8Array = secKeyBin.slice(32, 64);
    const pubKey: Uint8Array = hexToBin(publicKey);

    const rMessage = new Uint8Array(eR.length + payload.length);
    rMessage.set(eR, 0);
    rMessage.set(payload, eR.length);
    const rDigest: Uint8Array = sha512(rMessage);
    const r: bigint = bytesToNumberLE(rDigest) % ED25519_ORDER;

    const R: Uint8Array = ed25519.Point.BASE.multiply(r).toBytes();

    const kMessage = new Uint8Array(R.length + pubKey.length + payload.length);
    kMessage.set(R, 0);
    kMessage.set(pubKey, R.length);
    kMessage.set(payload, R.length + pubKey.length);
    const kDigest: Uint8Array = sha512(kMessage);
    const k: bigint = bytesToNumberLE(kDigest) % ED25519_ORDER;

    const s_scalar: bigint = bytesToNumberLE(eL);
    const S: bigint = (r + k * s_scalar) % ED25519_ORDER;

    const signature = new Uint8Array(64);
    signature.set(R, 0);
    signature.set(numberToBytesLE(S, 32), 32);
    return signature;
  }

  public verify(
    payload: Uint8Array,
    signature: Uint8Array,
    publicKey: Uint8Array,
  ): boolean {
    return verifySig(payload, signature, publicKey);
  }
}
