import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import {
  type Apdu,
  ApduBuilder,
  type ApduResponse,
  type CommandResult,
  type DeviceManagementKit,
  type DeviceSessionId,
  GetAppAndVersionCommand,
  type GetAppAndVersionResponse,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import {
  type BuildTransactionResult,
  buildTransferPayload,
  buildTxPayload,
  GetPublicKeyCommand,
  type GetPublicKeyResult,
  PromptPublicKeyCommand,
  SignHashCommand,
  SignTransferTxCommand,
  SignTxCommand,
  type TransferCrossChainTxParams,
  type TransferTxParams,
} from '../commands';
import {
  CLA_KADENA,
  INS_SIGN_TRANSFER_TX,
  INS_SIGN_TX,
  MAX_APDU_PAYLOAD_SIZE,
  P1_FIRST_CHUNK,
  P1_LAST_CHUNK,
} from '../constants';
import { KadenaCommandError, type KadenaCommandErrorCode } from '../errors';

export interface KadenaSignerArgs {
  readonly dmk: DeviceManagementKit;
  readonly sessionId: DeviceSessionId;
}

export class KadenaSigner {
  public readonly dmk: DeviceManagementKit;
  public readonly sessionId: DeviceSessionId;

  constructor({ dmk, sessionId }: KadenaSignerArgs) {
    this.dmk = dmk;
    this.sessionId = sessionId;
  }

  public async getVersion(): Promise<GetAppAndVersionResponse> {
    const result: CommandResult<GetAppAndVersionResponse, void> =
      await this.dmk.sendCommand({
        sessionId: this.sessionId,
        command: new GetAppAndVersionCommand(),
      });

    if (!isSuccessCommandResult(result)) {
      throw new Error(
        (result.error as KadenaCommandError).message ||
          'Failed to get version from Kadena app.',
      );
    }
    return result.data;
  }

  public async getPublicKey(
    path: string,
    prompt: boolean = false,
  ): Promise<GetPublicKeyResult> {
    const command: PromptPublicKeyCommand | GetPublicKeyCommand = prompt
      ? new PromptPublicKeyCommand({ path })
      : new GetPublicKeyCommand({ path });

    const result: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
      await this.dmk.sendCommand({
        sessionId: this.sessionId,
        command,
      });

    if (!isSuccessCommandResult(result)) {
      throw new Error(
        (result.error as KadenaCommandError).message ||
          'Failed to get public key from Kadena app.',
      );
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
      await this.dmk.sendCommand({
        sessionId: this.sessionId,
        command: new SignHashCommand({ path, hash: hashBytes }),
      });

    if (!isSuccessCommandResult(result)) {
      throw new Error(
        (result.error as KadenaCommandError).message ||
          'Failed to sign hash on Kadena app.',
      );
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
    const fullPayload: Uint8Array = buildTxPayload(path, tx);

    if (fullPayload.length <= MAX_APDU_PAYLOAD_SIZE) {
      const result: CommandResult<Uint8Array, KadenaCommandErrorCode> =
        await this.dmk.sendCommand({
          sessionId: this.sessionId,
          command: new SignTxCommand({ path, tx, p1: P1_LAST_CHUNK }),
        });

      if (!isSuccessCommandResult(result)) {
        throw new Error(
          (result.error as KadenaCommandError).message ||
            'Failed to sign transaction on Kadena app.',
        );
      }
      return result.data;
    }

    let offset: number = 0;
    let finalResponse: ApduResponse | undefined;

    while (offset < fullPayload.length) {
      const chunkSize: number = Math.min(
        MAX_APDU_PAYLOAD_SIZE,
        fullPayload.length - offset,
      );
      const isLastChunk: boolean = offset + chunkSize >= fullPayload.length;
      const p1: number = isLastChunk ? P1_LAST_CHUNK : P1_FIRST_CHUNK;
      const chunkData: Uint8Array = fullPayload.subarray(
        offset,
        offset + chunkSize,
      );

      const apdu: Apdu = new ApduBuilder({
        cla: CLA_KADENA,
        ins: INS_SIGN_TX,
        p1,
        p2: 0x00,
      })
        .addBufferToData(chunkData)
        .build();

      finalResponse = await this.dmk.sendApdu({
        sessionId: this.sessionId,
        apdu: apdu.getRawApdu(),
      });

      offset += chunkSize;
    }

    if (!finalResponse) {
      throw new Error('No response received from Kadena Ledger app.');
    }

    const command: SignTxCommand = new SignTxCommand({ path, tx });
    const result: CommandResult<Uint8Array, KadenaCommandErrorCode> =
      command.parseResponse(finalResponse);

    if (!isSuccessCommandResult(result)) {
      throw new Error(
        (result.error as KadenaCommandError).message ||
          'Failed to sign chunked transaction.',
      );
    }
    return result.data;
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
    const targetChain: number = params.targetChain ?? params.targetChain ?? 0;
    if (params.chainId === targetChain) {
      throw new Error(
        "Recipient chainId is same as sender's in a cross-chain transfer.",
      );
    }
    return this._signTxInternal(params, 2);
  }

  private async _signTxInternal(
    params: TransferCrossChainTxParams,
    txType: number,
  ): Promise<BuildTransactionResult> {
    const payload: Uint8Array = buildTransferPayload(params, txType);

    if (payload.length <= MAX_APDU_PAYLOAD_SIZE) {
      const result: CommandResult<
        BuildTransactionResult,
        KadenaCommandErrorCode
      > = await this.dmk.sendCommand({
        sessionId: this.sessionId,
        command: new SignTransferTxCommand({
          params,
          txType,
          p1: 0x00,
        }),
      });

      if (!isSuccessCommandResult(result)) {
        throw new Error(
          (result.error as KadenaCommandError).message ||
            'Failed to sign transfer on Kadena app.',
        );
      }
      return result.data;
    }

    let offset: number = 0;
    let finalResponse: ApduResponse | undefined;

    while (offset < payload.length) {
      const chunkSize: number = Math.min(
        MAX_APDU_PAYLOAD_SIZE,
        payload.length - offset,
      );
      const chunkData: Uint8Array = payload.subarray(
        offset,
        offset + chunkSize,
      );

      const apdu: Apdu = new ApduBuilder({
        cla: CLA_KADENA,
        ins: INS_SIGN_TRANSFER_TX,
        p1: 0x00,
        p2: 0x00,
      })
        .addBufferToData(chunkData)
        .build();

      finalResponse = await this.dmk.sendApdu({
        sessionId: this.sessionId,
        apdu: apdu.getRawApdu(),
      });

      offset += chunkSize;
    }

    if (!finalResponse) {
      throw new Error('No response received from Kadena Ledger app.');
    }

    const command: SignTransferTxCommand = new SignTransferTxCommand({
      params,
      txType,
    });
    const result: CommandResult<
      BuildTransactionResult,
      KadenaCommandErrorCode
    > = command.parseResponse(finalResponse);
    if (isSuccessCommandResult(result)) {
      return result.data;
    }
    throw new Error(
      (result.error as KadenaCommandError).message ||
        'Failed to sign chunked transfer transaction.',
    );
  }
}
