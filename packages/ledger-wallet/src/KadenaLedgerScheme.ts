import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  SignatureAlgorithm,
  type IPublicKey,
} from '@dn-labs/kadena-types/signing';
import { verifySig } from '@dn-labs/kadena-utils/crypto';
import {
  CoinType,
  KADENA_ADDRESS_PREFIX,
  KADENA_KIP0026_PATH_REGEX,
  MAX_HARDENED_INDEX,
  type IHardwareConnection,
  type IHardwarePathParams,
  type IHardwareWalletScheme,
  type SchemeId,
} from '@dn-labs/wallet-sdk';
import {
  KadenaLedgerClient,
  type KadenaClientConnection,
} from './KadenaLedgerClient';

export class KadenaLedgerScheme implements IHardwareWalletScheme<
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
    if (index < 0 || !Number.isInteger(index) || index > MAX_HARDENED_INDEX) {
      throw new Error(
        `Invalid child index: ${index}. Must be integer between 0 and ${MAX_HARDENED_INDEX}.`,
      );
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

  public async deriveKeyPair(
    connection: IHardwareConnection,
    pathOrParams: string | IHardwarePathParams,
  ): Promise<IPublicKey> {
    const client: KadenaLedgerClient = new KadenaLedgerClient(
      connection.transport as KadenaClientConnection,
    );
    const path: string =
      typeof pathOrParams === 'string'
        ? pathOrParams
        : this.buildPath(pathOrParams);

    if (!this.validatePath(path)) {
      throw new Error(
        `Invalid Kadena derivation path: "${path}". Expected format: m/44'/626'/<index>'.`,
      );
    }

    const { publicKey }: { publicKey: HexString } =
      await client.getPublicKey(path);
    return {
      publicKey,
    };
  }

  public async sign(
    message: Uint8Array | string,
    connection: IHardwareConnection,
  ): Promise<Uint8Array> {
    const client: KadenaLedgerClient = new KadenaLedgerClient(
      connection.transport as KadenaClientConnection,
    );
    const path: string = `m/44'/${CoinType.Kadena.toString()}'/0'`;
    const msgBytes: Uint8Array =
      typeof message === 'string' ? new TextEncoder().encode(message) : message;
    if (msgBytes.length === 32) {
      return client.signHash(path, msgBytes);
    }
    return client.signTx(path, msgBytes);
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
