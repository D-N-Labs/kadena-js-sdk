import type { Base64Url, HexString } from '@dn-labs/kadena-types/encoding';
import {
  SignatureAlgorithm,
  type IPublicKey,
} from '@dn-labs/kadena-types/signing';
import {
  base64UrlDecodeArr,
  hashBin,
  hexToBin,
  verifySig,
} from '@dn-labs/kadena-utils/crypto';
import {
  CoinType,
  KADENA_ADDRESS_PREFIX,
  type IHardwarePathParams,
  type IHardwareWalletScheme,
  type SchemeId,
} from '@dn-labs/wallet-sdk';
import { KadenaLedgerClient } from './KadenaLedgerClient';
import {
  buildKadenaPath,
  resolveKadenaDerivationPath,
  validateKadenaPath,
} from './path';
import type { LedgerDerivationOptions } from './types';
import { classifySignPayload, type ClassifiedSignPayload } from './utils';

export class KadenaLedgerScheme implements IHardwareWalletScheme<
  KadenaLedgerClient,
  SignatureAlgorithm.Ed25519,
  IHardwarePathParams
> {
  public readonly id: SchemeId = 'kadena-ledger';
  public readonly coinType: CoinType = CoinType.Kadena;
  public readonly algorithm: SignatureAlgorithm.Ed25519 =
    SignatureAlgorithm.Ed25519;

  public getAddress(publicKey: HexString): string {
    return `${KADENA_ADDRESS_PREFIX}${publicKey}`;
  }

  public buildPath({ index }: IHardwarePathParams): string {
    return buildKadenaPath(index);
  }

  public validatePath(path: string): boolean {
    return validateKadenaPath(path);
  }

  public async deriveKeyPair(
    client: KadenaLedgerClient,
    pathOrParams: string | IHardwarePathParams,
  ): Promise<IPublicKey> {
    const { path } = resolveKadenaDerivationPath(pathOrParams);
    const { publicKey }: { publicKey: HexString } =
      await client.getPublicKey(path);
    return {
      publicKey,
    };
  }

  public async sign(
    message: Uint8Array | string,
    client: KadenaLedgerClient,
    options?: string | LedgerDerivationOptions,
  ): Promise<Uint8Array> {
    const { path } = resolveKadenaDerivationPath(options);
    const classified: ClassifiedSignPayload = classifySignPayload(message);
    if (classified.kind === 'hash') {
      return client.signHash(path, classified.bytes);
    }
    return client.signTx(path, classified.bytes);
  }

  public verify(
    payload: Uint8Array | string,
    signature: Uint8Array | HexString | string,
    publicKey: Uint8Array | HexString | string,
  ): boolean {
    if (typeof payload === 'string') {
      if (payload.length === 64 && /^[0-9a-fA-F]+$/.test(payload)) {
        const hexDigest: Uint8Array = hexToBin(payload);
        if (verifySig(hexDigest, signature, publicKey)) {
          return true;
        }
      }
      if (payload.length === 43 && /^[A-Za-z0-9_-]+$/.test(payload)) {
        try {
          const decoded: Uint8Array = base64UrlDecodeArr(payload as Base64Url);
          if (
            decoded.length === 32 &&
            verifySig(decoded, signature, publicKey)
          ) {
            return true;
          }
        } catch {
          // Fall through to UTF-8 payload verification
        }
      }
      const utf8Bytes: Uint8Array = new TextEncoder().encode(payload);
      if (
        utf8Bytes.length === 32 &&
        verifySig(utf8Bytes, signature, publicKey)
      ) {
        return true;
      }
      return verifySig(hashBin(utf8Bytes), signature, publicKey);
    }

    const msg: Uint8Array = payload.length === 32 ? payload : hashBin(payload);
    return verifySig(msg, signature, publicKey);
  }
}
