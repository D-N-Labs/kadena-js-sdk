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
import type {
  BuildTransactionResult,
  TransferCrossChainTxParams,
  TransferTxParams,
} from './types';
import { streamChunkedApdu } from './utils/apduStreamer';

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

    return new KadenaLedgerClient({ dmk, sessionId });
  }

  public async getVersion(): Promise<GetAppAndVersionResponse> {
    const result: CommandResult<GetAppAndVersionResponse> =
      await this.#dmk.sendCommand({
        sessionId: this.#sessionId,
        command: new GetAppAndVersionCommand(),
      });

    if (!isSuccessCommandResult(result)) {
      throw normalizeKadenaError(result.error);
    }
    return result.data;
  }

  public async getPublicKey(
    path: string,
    prompt: boolean = false,
  ): Promise<GetPublicKeyResult> {
    const result: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
      await this.#dmk.sendCommand({
        sessionId: this.#sessionId,
        command: new GetPublicKeyCommand({ path, prompt }),
      });

    if (!isSuccessCommandResult(result)) {
      throw result.error;
    }
    return result.data;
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

    const result: CommandResult<Uint8Array, KadenaCommandErrorCode> =
      await this.#dmk.sendCommand({
        sessionId: this.#sessionId,
        command: new SignHashCommand({ path, hash: hashBytes }),
      });

    if (!isSuccessCommandResult(result)) {
      throw result.error;
    }
    return result.data;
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
    return this.#executeChunkedCommand<Uint8Array>({
      ins: INS_SIGN_TX,
      payload: buildTxPayload(path, tx),
      singleChunkCommand: new SignTxCommand({ path, tx, p1: 0x00 }),
      parseCommand: new SignTxCommand({ path, tx }),
      getP1: (): number => 0x00,
    });
  }

  public async signTransferTx(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    const p1: TransferCrossChainTxParams = {
      ...params,
      targetChain: 0,
    };
    return this._signTxInternal(p1, 0);
  }

  public async signTransferCreateTx(
    params: TransferTxParams,
  ): Promise<BuildTransactionResult> {
    const p1: TransferCrossChainTxParams = {
      ...params,
      targetChain: 0,
    };
    return this._signTxInternal(p1, 1);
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
    return this._signTxInternal(params, 2);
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
    if (options.payload.length <= MAX_APDU_PAYLOAD_SIZE) {
      const result: CommandResult<T, KadenaCommandErrorCode> =
        await this.#dmk.sendCommand({
          sessionId: this.#sessionId,
          command: options.singleChunkCommand,
        });

      if (!isSuccessCommandResult(result)) {
        throw result.error;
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
      throw result.error;
    }
    return result.data;
  }

  private async _signTxInternal(
    params: TransferCrossChainTxParams,
    txType: number,
  ): Promise<BuildTransactionResult> {
    return this.#executeChunkedCommand<BuildTransactionResult>({
      ins: INS_SIGN_TRANSFER_TX,
      payload: buildTransferPayload(params, txType),
      singleChunkCommand: new SignTransferTxCommand({
        params,
        txType,
        p1: 0x00,
      }),
      parseCommand: new SignTransferTxCommand({ params, txType }),
      getP1: (): number => 0x00,
    });
  }
}
