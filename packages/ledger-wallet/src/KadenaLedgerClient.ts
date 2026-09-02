import type {
  DeviceManagementKit,
  DeviceSessionId,
  GetAppAndVersionResponse,
  TransportFactory,
} from '@ledgerhq/device-management-kit';
import { DeviceManagementKitBuilder } from '@ledgerhq/device-management-kit';
import { firstValueFrom } from 'rxjs';
import type {
  BuildTransactionResult,
  GetPublicKeyResult,
  TransferCrossChainTxParams,
  TransferTxParams,
} from './commands';
import { KadenaSigner } from './signer';

export type {
  BuildTransactionResult,
  GetPublicKeyResult,
  TransferCrossChainTxParams,
  TransferTxParams,
};

export type KadenaClientConnection =
  KadenaSigner | { dmk: DeviceManagementKit; sessionId: DeviceSessionId };

export class KadenaLedgerClient {
  readonly #signer: KadenaSigner;

  constructor(connection: KadenaClientConnection) {
    if (connection instanceof KadenaSigner) {
      this.#signer = connection;
    } else {
      this.#signer = new KadenaSigner(connection);
    }
  }

  public static async createWithTransport(
    transportFactory: TransportFactory,
  ): Promise<KadenaLedgerClient> {
    const dmk: DeviceManagementKit = new DeviceManagementKitBuilder()
      .addTransport(transportFactory)
      .build();

    const discovered = await firstValueFrom(dmk.startDiscovering({}));
    const sessionId: DeviceSessionId = await dmk.connect({
      device: discovered,
    });

    return new KadenaLedgerClient({ dmk, sessionId });
  }

  public get signer(): KadenaSigner {
    return this.#signer;
  }

  public async getVersion(): Promise<GetAppAndVersionResponse> {
    return this.#signer.getVersion();
  }

  public async verifyAddress(path: string): Promise<GetPublicKeyResult> {
    return this.#signer.verifyAddress(path);
  }

  public async getPublicKey(
    path: string,
    prompt: boolean = false,
  ): Promise<GetPublicKeyResult> {
    return this.#signer.getPublicKey(path, prompt);
  }

  public async getAddress(
    path: string,
    prompt: boolean = false,
  ): Promise<string> {
    return this.#signer.getAddress(path, prompt);
  }

  public async signHash(
    path: string,
    hash: Uint8Array | string,
  ): Promise<Uint8Array> {
    return this.#signer.signHash(path, hash);
  }

  public async signTransaction(
    path: string,
    tx: Uint8Array | string,
  ): Promise<Uint8Array> {
    return this.signTx(path, tx);
  }

  public async signTx(
    path: string,
    tx: Uint8Array | string,
  ): Promise<Uint8Array> {
    return this.#signer.signTx(path, tx);
  }

  public async signTransferTx(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    return this.#signer.signTransferTx(params);
  }

  public async signTransferCreateTx(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    return this.#signer.signTransferCreateTx(params);
  }

  public async signTransferCrossChainTx(
    params: TransferCrossChainTxParams,
  ): Promise<BuildTransactionResult> {
    return this.#signer.signTransferCrossChainTx(params);
  }

  public async close(): Promise<void> {
    await this.#signer.dmk.disconnect({ sessionId: this.#signer.sessionId });
  }
}
