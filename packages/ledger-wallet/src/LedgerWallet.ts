import type { HexString } from '@dn-labs/kadena-types/encoding';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import {
  createHardwareAccount,
  type IHardwareAccount,
  type IHardwareWalletScheme,
} from '@dn-labs/wallet-sdk';
import type {
  GetAppAndVersionResponse,
  TransportFactory,
} from '@ledgerhq/device-management-kit';
import { KadenaLedgerClient } from './KadenaLedgerClient';
import { KadenaLedgerScheme } from './KadenaLedgerScheme';
import { resolveKadenaDerivationPath } from './path';
import type {
  BuildTransactionResult,
  GetPublicKeyResult,
  LedgerDerivationOptions,
  TransferCrossChainTxParams,
  TransferTxParams,
} from './types';
import { type ClassifiedSignPayload, classifySignPayload } from './utils';

export class LedgerWallet {
  readonly #client: KadenaLedgerClient;
  readonly #scheme: IHardwareWalletScheme<KadenaLedgerClient>;
  private _closed: boolean = false;

  constructor(
    client: KadenaLedgerClient,
    scheme: IHardwareWalletScheme<KadenaLedgerClient> = new KadenaLedgerScheme(),
  ) {
    this.#client = client;
    this.#scheme = scheme;
  }

  public static async fromTransport(
    transportFactory: TransportFactory,
    scheme: IHardwareWalletScheme<KadenaLedgerClient> = new KadenaLedgerScheme(),
  ): Promise<LedgerWallet> {
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(transportFactory);
    return new LedgerWallet(client, scheme);
  }

  private assertNotClosed(): void {
    if (this._closed) {
      throw new Error('LedgerWallet has been closed.');
    }
  }

  public async getVersion(): Promise<GetAppAndVersionResponse> {
    this.assertNotClosed();
    return this.#client.getVersion();
  }

  public async getPublicKey(
    options?: LedgerDerivationOptions,
  ): Promise<HexString> {
    this.assertNotClosed();
    const { path, prompt } = this.resolveDerivation(options);
    const { publicKey }: { publicKey: HexString } =
      await this.#client.getPublicKey(path, prompt);
    return publicKey;
  }

  public async verifyAddress(
    options?: LedgerDerivationOptions,
  ): Promise<GetPublicKeyResult> {
    this.assertNotClosed();
    const { path } = this.resolveDerivation(options);
    return this.#client.verifyAddress(path);
  }

  public async getAccount(
    options?: LedgerDerivationOptions,
  ): Promise<IHardwareAccount> {
    this.assertNotClosed();
    const { path, prompt, index } = this.resolveDerivation(options);
    const { publicKey }: { publicKey: HexString } =
      await this.#client.getPublicKey(path, prompt);

    return createHardwareAccount({
      publicKey,
      index,
      scheme: this.#scheme,
      signer: async (payload: Uint8Array | string): Promise<Uint8Array> =>
        this.sign(payload, { index, path }),
    });
  }

  public async sign(
    payload: Uint8Array | string,
    options?: LedgerDerivationOptions,
  ): Promise<Uint8Array> {
    this.assertNotClosed();
    const { path } = this.resolveDerivation(options);
    const classified: ClassifiedSignPayload = classifySignPayload(payload);
    if (classified.kind === 'hash') {
      return this.#client.signHash(path, classified.bytes);
    }
    return this.#client.signTx(path, classified.bytes);
  }

  public async signTransfer(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    this.assertNotClosed();
    const { path } = this.resolveDerivation({
      index: params.index,
      path: params.path,
    });
    return this.#client.signTransferTx({ ...params, path });
  }

  public async signTransferCreate(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    this.assertNotClosed();
    const { path } = this.resolveDerivation({
      index: params.index,
      path: params.path,
    });
    return this.#client.signTransferCreateTx({ ...params, path });
  }

  public async signTransferCrossChain(
    params: TransferCrossChainTxParams,
  ): Promise<BuildTransactionResult> {
    this.assertNotClosed();
    const { path } = this.resolveDerivation({
      index: params.index,
      path: params.path,
    });
    return this.#client.signTransferCrossChainTx({ ...params, path });
  }

  public verify(
    payload: Uint8Array | string,
    signature: Uint8Array | HexString | string,
    publicKey: Uint8Array | HexString | string,
  ): boolean {
    const sigBytes: Uint8Array =
      typeof signature === 'string' ? hexToBin(signature) : signature;
    const pubKeyBytes: Uint8Array =
      typeof publicKey === 'string' ? hexToBin(publicKey) : publicKey;
    return this.#scheme.verify(payload, sigBytes, pubKeyBytes);
  }

  public async close(): Promise<void> {
    this._closed = true;
    await this.#client.close();
  }

  public get isClosed(): boolean {
    return this._closed;
  }

  private resolveDerivation(options: LedgerDerivationOptions = {}): {
    index: number;
    prompt: boolean;
    path: string;
  } {
    const { prompt = false } = options;
    if (options.path !== undefined) {
      if (!this.#scheme.validatePath(options.path)) {
        throw new Error(
          `Invalid Kadena derivation path: "${options.path}". Expected format: m/44'/626'/<index>'.`,
        );
      }
      const resolved = resolveKadenaDerivationPath({
        index: options.index,
        path: options.path,
      });
      return {
        index: resolved.index,
        path: resolved.path,
        prompt,
      };
    }

    const index: number = options.index ?? 0;
    const path: string = this.#scheme.buildPath({
      index,
    });
    return {
      index,
      path,
      prompt,
    };
  }
}
