import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import type { IHardwareTransport } from '@dn-labs/wallet-sdk';
import {
  ApduResponse,
  type Command,
  type CommandResult,
  type DeviceManagementKit,
  DeviceManagementKitBuilder,
  type DeviceSessionId,
  type DiscoveredDevice,
  GetAppAndVersionCommand,
  type GetAppAndVersionResponse,
  isSuccessCommandResult,
  type TransportFactory,
} from '@ledgerhq/device-management-kit';
import { firstValueFrom } from 'rxjs';
import {
  buildTransferPayload,
  buildTxPayload,
  GetPublicKeyCommand,
  type GetPublicKeyResult,
  type NormalizedTransferParams,
  normalizeTransferParams,
  SignHashCommand,
  SignTransferTxCommand,
  SignTxCommand,
} from './commands';
import {
  INS_SIGN_TRANSFER_TX,
  INS_SIGN_TX,
  MAX_APDU_PAYLOAD_SIZE,
} from './constants';
import { type KadenaCommandErrorCode, normalizeKadenaError } from './errors';
import {
  type BuildTransactionResult,
  TransactionType,
  type TransferCrossChainTxParams,
  type TransferTxParams,
} from './types';
import { streamChunkedApdu } from './utils';

export type KadenaClientOptions = {
  dmk: DeviceManagementKit;
  sessionId: DeviceSessionId;
};

export class KadenaLedgerClient implements IHardwareTransport {
  readonly #dmk: DeviceManagementKit;
  readonly #sessionId: DeviceSessionId;

  constructor(options: KadenaClientOptions) {
    this.#dmk = options.dmk;
    this.#sessionId = options.sessionId;
  }

  public static async createWithTransport(
    transportFactory: TransportFactory,
  ): Promise<KadenaLedgerClient> {
    const dmk: DeviceManagementKit = new DeviceManagementKitBuilder()
      .addTransport(transportFactory)
      .build();

    const discovered: DiscoveredDevice = await firstValueFrom(
      dmk.startDiscovering({}),
    );
    const sessionId: DeviceSessionId = await dmk.connect({
      device: discovered,
    });
    dmk.disableDeviceSessionRefresher({
      sessionId,
      blockerId: 'kadena-ledger-client',
    });

    return new KadenaLedgerClient({ dmk, sessionId });
  }

  public async getVersion(): Promise<GetAppAndVersionResponse> {
    try {
      const result: CommandResult<GetAppAndVersionResponse> =
        await this.#dmk.sendCommand({
          sessionId: this.#sessionId,
          command: new GetAppAndVersionCommand(),
        });

      if (!isSuccessCommandResult(result)) {
        throw normalizeKadenaError(result.error);
      }
      return result.data;
    } catch (err: unknown) {
      throw normalizeKadenaError(err);
    }
  }

  public async getPublicKey(
    path: string,
    prompt: boolean = false,
  ): Promise<GetPublicKeyResult> {
    const command: GetPublicKeyCommand = new GetPublicKeyCommand({
      path,
      prompt,
    });
    try {
      const result: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        await this.#dmk.sendCommand({
          sessionId: this.#sessionId,
          command,
        });

      if (!isSuccessCommandResult(result)) {
        throw normalizeKadenaError(result.error);
      }
      return result.data;
    } catch (err: unknown) {
      throw normalizeKadenaError(err);
    }
  }

  public async getAddress(
    path: string,
    prompt: boolean = false,
  ): Promise<string> {
    const { address }: GetPublicKeyResult = await this.getPublicKey(
      path,
      prompt,
    );
    return address;
  }

  public async verifyAddress(path: string): Promise<GetPublicKeyResult> {
    return this.getPublicKey(path, true);
  }

  public async signHash(
    path: string,
    hash: Uint8Array | string,
  ): Promise<Uint8Array> {
    let hashBytes: Uint8Array;
    if (typeof hash === 'string') {
      if (hash.length === 64 && /^[0-9a-fA-F]+$/.test(hash)) {
        hashBytes = hexToBin(hash);
      } else {
        hashBytes = new TextEncoder().encode(hash);
      }
    } else {
      hashBytes = hash;
    }

    if (hashBytes.length !== 32) {
      throw new Error(
        `Invalid hash length (${hashBytes.length} bytes). Expected 32 bytes.`,
      );
    }

    const command: SignHashCommand = new SignHashCommand({
      path,
      hash: hashBytes,
    });
    try {
      const result: CommandResult<Uint8Array, KadenaCommandErrorCode> =
        await this.#dmk.sendCommand({
          sessionId: this.#sessionId,
          command,
        });

      if (!isSuccessCommandResult(result)) {
        throw normalizeKadenaError(result.error);
      }
      return result.data;
    } catch (err: unknown) {
      throw normalizeKadenaError(err);
    }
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
    const payload: Uint8Array = buildTxPayload(path, tx);
    const command: SignTxCommand = new SignTxCommand({
      path,
      tx,
      p1: 0x00,
      rawChunkPayload: payload,
    });
    return this.#executeChunkedCommand<Uint8Array>({
      ins: INS_SIGN_TX,
      payload,
      singleChunkCommand: command,
      parseCommand: command,
    });
  }

  public async signTransferTx(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    const p1: TransferCrossChainTxParams = {
      ...params,
      targetChain: 0,
    };
    return this._signTxInternal(p1, TransactionType.TRANSFER);
  }

  public async signTransferCreateTx(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    const p1: TransferCrossChainTxParams = {
      ...params,
      targetChain: 0,
    };
    return this._signTxInternal(p1, TransactionType.TRANSFER_CREATE);
  }

  public async signTransferCrossChainTx(
    params: TransferCrossChainTxParams,
  ): Promise<BuildTransactionResult> {
    const targetChain: number = params.targetChain ?? 0;
    if (params.chainId === targetChain) {
      throw new Error(
        "Recipient chainId is same as sender's in a cross-chain transfer.",
      );
    }
    return this._signTxInternal(params, TransactionType.TRANSFER_CROSSCHAIN);
  }

  public async close(): Promise<void> {
    await this.#dmk.disconnect({
      sessionId: this.#sessionId,
    });
  }

  async #executeChunkedCommand<T>(options: {
    readonly ins: number;
    readonly payload: Uint8Array;
    readonly singleChunkCommand: Command<T, unknown, KadenaCommandErrorCode>;
    readonly parseCommand: Command<T, unknown, KadenaCommandErrorCode>;
    readonly getP1?: (isLast: boolean) => number;
  }): Promise<T> {
    try {
      if (options.payload.length <= MAX_APDU_PAYLOAD_SIZE) {
        const result: CommandResult<T, KadenaCommandErrorCode> =
          await this.#dmk.sendCommand({
            sessionId: this.#sessionId,
            command: options.singleChunkCommand,
          });

        if (!isSuccessCommandResult(result)) {
          throw normalizeKadenaError(result.error);
        }
        return result.data;
      }

      const finalResponse: ApduResponse = await streamChunkedApdu(
        (apdu: Uint8Array): Promise<ApduResponse> =>
          this.#dmk.sendApdu({
            sessionId: this.#sessionId,
            apdu,
          }),
        {
          ins: options.ins,
          payload: options.payload,
          getP1: options.getP1,
        },
      );

      const result: CommandResult<T, KadenaCommandErrorCode> =
        options.parseCommand.parseResponse(finalResponse);

      if (!isSuccessCommandResult(result)) {
        throw normalizeKadenaError(result.error);
      }
      return result.data;
    } catch (err: unknown) {
      throw normalizeKadenaError(err);
    }
  }

  private async _signTxInternal(
    params: TransferCrossChainTxParams,
    txType: TransactionType,
  ): Promise<BuildTransactionResult> {
    const normalizedParams: NormalizedTransferParams = normalizeTransferParams(
      params,
      txType,
    );
    const payload: Uint8Array = buildTransferPayload(normalizedParams, txType);
    const command: SignTransferTxCommand = new SignTransferTxCommand({
      params: normalizedParams,
      txType,
      p1: 0x00,
      rawChunkPayload: payload,
    });
    return this.#executeChunkedCommand<BuildTransactionResult>({
      ins: INS_SIGN_TRANSFER_TX,
      payload,
      singleChunkCommand: command,
      parseCommand: command,
    });
  }
}
