import {
  type ApduResponse,
  type CommandResult,
  type DeviceActionIntermediateValue,
  type DmkError,
  type InternalApi,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import { Either } from 'purify-ts';
import { buildTxPayload, SignTxCommand } from '../commands';
import {
  INS_SIGN_TX,
  MAX_APDU_PAYLOAD_SIZE,
  P1_LAST_CHUNK,
} from '../constants';
import { type KadenaCommandErrorCode } from '../errors';
import {
  type ChunkProgressInfo,
  streamChunkedApdu,
} from '../utils/apduStreamer';
import {
  type ActionExecutionContext,
  BaseDeviceAction,
} from './BaseDevice.action';

export interface SignTransactionActionInput {
  readonly path: string;
  readonly tx: Uint8Array | string;
}

export interface SignTransactionIntermediateValue extends DeviceActionIntermediateValue {
  readonly requiredUserInteraction: string;
  readonly progress?: number;
}

export class SignTransactionAction extends BaseDeviceAction<
  Uint8Array,
  SignTransactionActionInput,
  SignTransactionIntermediateValue
> {
  constructor(input: SignTransactionActionInput) {
    super(input);
  }

  protected async executeStep(
    api: InternalApi,
    context: ActionExecutionContext<SignTransactionIntermediateValue>,
  ): Promise<Uint8Array> {
    const fullPayload: Uint8Array = buildTxPayload(
      this.input.path,
      this.input.tx,
    );

    context.emitIntermediate({
      requiredUserInteraction: 'Sending transaction data to Ledger',
      progress: 0,
    });

    if (fullPayload.length <= MAX_APDU_PAYLOAD_SIZE) {
      context.emitIntermediate({
        requiredUserInteraction:
          'Review and approve transaction on Ledger screen',
        progress: 100,
      });

      const result: CommandResult<Uint8Array, KadenaCommandErrorCode> =
        await api.sendCommand(
          new SignTxCommand({
            path: this.input.path,
            tx: this.input.tx,
            p1: P1_LAST_CHUNK,
          }),
        );

      if (!isSuccessCommandResult(result)) {
        throw result.error;
      }

      return result.data;
    }

    const finalResponse: ApduResponse = await streamChunkedApdu(
      async (rawApdu: Uint8Array): Promise<ApduResponse> => {
        const apduResponse: Either<DmkError, ApduResponse> =
          await api.sendApdu(rawApdu);
        if (apduResponse.isLeft()) {
          throw apduResponse.extract();
        }
        return apduResponse.extract() as ApduResponse;
      },
      {
        ins: INS_SIGN_TX,
        payload: fullPayload,
        isCancelled: context.isCancelled,
        onProgress: ({
          progressPercent,
          isLastChunk,
        }: ChunkProgressInfo): void => {
          context.emitIntermediate({
            requiredUserInteraction: isLastChunk
              ? 'Review and approve transaction on Ledger screen'
              : 'Streaming transaction data...',
            progress: progressPercent,
          });
        },
      },
    );

    const command: SignTxCommand = new SignTxCommand({
      path: this.input.path,
      tx: this.input.tx,
    });

    const parsed: CommandResult<Uint8Array, KadenaCommandErrorCode> =
      command.parseResponse(finalResponse);
    if (!isSuccessCommandResult(parsed)) {
      throw parsed.error;
    }

    return parsed.data;
  }
}
