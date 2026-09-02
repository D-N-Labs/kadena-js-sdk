import type { HexString } from '@dn-labs/kadena-types/encoding';
import type {
  IHardwareAccount,
  IHardwarePathParams,
  IHardwareWalletScheme,
} from '@dn-labs/wallet-sdk';
import { HardwareAccountBuilder } from '@dn-labs/wallet-sdk';
import type {
  GetAppAndVersionResponse,
  TransportFactory,
} from '@ledgerhq/device-management-kit';
import type {
  BuildTransactionResult,
  TransferCrossChainTxParams,
  TransferTxParams,
} from './commands';
import {
  type KadenaClientConnection,
  KadenaLedgerClient,
} from './KadenaLedgerClient';
import { KadenaLedgerScheme } from './KadenaLedgerScheme';
import { KadenaSigner } from './signer';

export interface LedgerDerivationOptions {
  readonly index?: number;
  readonly prompt?: boolean;
  readonly pathParams?: IHardwarePathParams;
}

export type {
  BuildTransactionResult,
  GetAppAndVersionResponse,
  TransferCrossChainTxParams,
  TransferTxParams,
};

export class LedgerWallet {
  readonly #client: KadenaLedgerClient;
  readonly #scheme: IHardwareWalletScheme;
  private _closed: boolean = false;

  constructor(
    connection: KadenaClientConnection | KadenaLedgerClient,
    scheme: IHardwareWalletScheme = new KadenaLedgerScheme(),
  ) {
    if (connection instanceof KadenaLedgerClient) {
      this.#client = connection;
    } else {
      this.#client = new KadenaLedgerClient(connection);
    }
    this.#scheme = scheme;
  }

  public static async fromTransport(
    transportFactory: TransportFactory,
    scheme: IHardwareWalletScheme = new KadenaLedgerScheme(),
  ): Promise<LedgerWallet> {
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(transportFactory);
    return new LedgerWallet(client, scheme);
  }

  public get client(): KadenaLedgerClient {
    return this.#client;
  }

  public get signer(): KadenaSigner | undefined {
    return this.#client.signer;
  }

  public get scheme(): IHardwareWalletScheme {
    return this.#scheme;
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
    indexOrOptions?: number | LedgerDerivationOptions,
  ): Promise<HexString> {
    this.assertNotClosed();
    const { index, prompt }: { index: number; prompt: boolean } =
      this.resolveOptions(indexOrOptions);
    const path: string = this.#scheme.buildPath({ index });
    const { publicKey }: { publicKey: HexString } =
      await this.#client.getPublicKey(path, prompt);
    return publicKey;
  }

  public async verifyAddress(
    indexOrOptions?: number | LedgerDerivationOptions,
  ): Promise<{ publicKey: HexString; address: string }> {
    this.assertNotClosed();
    const { index }: { index: number } = this.resolveOptions(indexOrOptions);
    const path: string = this.#scheme.buildPath({ index });
    return this.#client.verifyAddress(path);
  }

  public async getAccount(
    indexOrOptions?: number | LedgerDerivationOptions,
  ): Promise<IHardwareAccount> {
    this.assertNotClosed();
    const { index, prompt }: { index: number; prompt: boolean } =
      this.resolveOptions(indexOrOptions);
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

  private resolveOptions(indexOrOptions?: number | LedgerDerivationOptions): {
    index: number;
    prompt: boolean;
  } {
    if (typeof indexOrOptions === 'number') {
      return {
        index: indexOrOptions,
        prompt: false,
      };
    }
    if (typeof indexOrOptions === 'object' && indexOrOptions !== null) {
      return {
        index: indexOrOptions.pathParams?.index ?? indexOrOptions.index ?? 0,
        prompt: indexOrOptions.prompt ?? false,
      };
    }
    return {
      index: 0,
      prompt: false,
    };
  }
}
