import type { HexString } from '@dn-labs/kadena-types/encoding';
import type {
  IHardwareAccount,
  IHardwareWalletScheme,
} from '@dn-labs/wallet-sdk';
import { HardwareAccountBuilder } from '@dn-labs/wallet-sdk';
import type {
  GetAppAndVersionResponse,
  TransportFactory,
} from '@ledgerhq/device-management-kit';
import { KadenaLedgerClient } from './KadenaLedgerClient';
import { KadenaLedgerScheme } from './KadenaLedgerScheme';
import type {
  BuildTransactionResult,
  LedgerDerivationOptions,
  TransferCrossChainTxParams,
  TransferTxParams,
} from './types';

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
    const { index, prompt }: { index: number; prompt: boolean } =
      this.resolveOptions(options);
    const path: string = this.#scheme.buildPath({ index });
    const { publicKey }: { publicKey: HexString } =
      await this.#client.getPublicKey(path, prompt);
    return publicKey;
  }

  public async verifyAddress(
    options?: LedgerDerivationOptions,
  ): Promise<{ publicKey: HexString; address: string }> {
    this.assertNotClosed();
    const { index }: { index: number } = this.resolveOptions(options);
    const path: string = this.#scheme.buildPath({ index });
    return this.#client.verifyAddress(path);
  }

  public async getAccount(
    options?: LedgerDerivationOptions,
  ): Promise<IHardwareAccount> {
    this.assertNotClosed();
    const { index, prompt }: { index: number; prompt: boolean } =
      this.resolveOptions(options);
    const path: string = this.#scheme.buildPath({ index });
    const { publicKey }: { publicKey: HexString } =
      await this.#client.getPublicKey(path, prompt);

    return new HardwareAccountBuilder()
      .setPublicKey(publicKey)
      .setIndex(index)
      .setScheme(this.#scheme)
      .setSigner(async (payload: Uint8Array | string): Promise<Uint8Array> => {
        this.assertNotClosed();
        const payloadBytes: Uint8Array =
          typeof payload === 'string'
            ? new TextEncoder().encode(payload)
            : payload;
        if (payloadBytes.length === 32) {
          return this.#client.signHash(path, payloadBytes);
        }
        return this.#client.signTx(path, payloadBytes);
      })
      .build();
  }

  public async sign(
    payload: Uint8Array | string,
    options?: LedgerDerivationOptions,
  ): Promise<Uint8Array> {
    this.assertNotClosed();
    const { index }: { index: number } = this.resolveOptions(options);
    const path: string = this.#scheme.buildPath({ index });
    const payloadBytes: Uint8Array =
      typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
    if (payloadBytes.length === 32) {
      return this.#client.signHash(path, payloadBytes);
    }
    return this.#client.signTx(path, payloadBytes);
  }

  public async signTransfer(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    this.assertNotClosed();
    return this.#client.signTransferTx(params);
  }

  public async signTransferCreate(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    this.assertNotClosed();
    return this.#client.signTransferCreateTx(params);
  }

  public async signTransferCrossChain(
    params: TransferCrossChainTxParams,
  ): Promise<BuildTransactionResult> {
    this.assertNotClosed();
    return this.#client.signTransferCrossChainTx(params);
  }

  public verify(
    payload: Uint8Array | string,
    signature: Uint8Array,
    publicKey: Uint8Array,
  ): boolean {
    return this.#scheme.verify(payload, signature, publicKey);
  }

  public async close(): Promise<void> {
    this._closed = true;
    await this.#client.close();
  }

  public get isClosed(): boolean {
    return this._closed;
  }

  private resolveOptions(options?: LedgerDerivationOptions): {
    index: number;
    prompt: boolean;
  } {
    if (options) {
      return {
        index: options.pathParams?.index ?? options.index ?? 0,
        prompt: options.prompt ?? false,
      };
    }
    return {
      index: 0,
      prompt: false,
    };
  }
}
