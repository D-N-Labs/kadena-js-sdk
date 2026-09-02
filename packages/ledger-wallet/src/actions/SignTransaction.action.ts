import {
  type Apdu,
  ApduBuilder,
  type ApduResponse,
  type CommandResult,
  type DeviceAction,
  type DeviceActionIntermediateValue,
  DeviceActionStatus,
  type DmkError,
  type ExecuteDeviceActionReturnType,
  type InternalApi,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import type { Either } from 'purify-ts';
import { Observable, Subject } from 'rxjs';
import { buildTxPayload, SignTxCommand } from '../commands';
import {
  CLA_KADENA,
  INS_SIGN_TX,
  MAX_APDU_PAYLOAD_SIZE,
  P1_FIRST_CHUNK,
  P1_LAST_CHUNK,
} from '../constants';
import type { KadenaCommandErrorCode } from '../errors';

export interface SignTransactionActionInput {
  readonly path: string;
  readonly tx: Uint8Array | string;
}

export interface SignTransactionIntermediateValue extends DeviceActionIntermediateValue {
  readonly requiredUserInteraction: string;
  readonly progress?: number;
}

export interface SignTransactionActionOutput {
  status: DeviceActionStatus;
  output?: Uint8Array;
  error?: DmkError;
  intermediateValue?: SignTransactionIntermediateValue;
}

export class SignTransactionAction implements DeviceAction<
  Uint8Array,
  SignTransactionActionInput,
  DmkError,
  SignTransactionIntermediateValue
> {
  public readonly input: SignTransactionActionInput;

  constructor(input: SignTransactionActionInput) {
    this.input = input;
  }

  public _execute(
    api: InternalApi,
  ): ExecuteDeviceActionReturnType<
    Uint8Array,
    DmkError,
    SignTransactionIntermediateValue
  > {
    const subject: Subject<SignTransactionActionOutput> =
      new Subject<SignTransactionActionOutput>();

    let isCancelled: boolean = false;

    const run = async (): Promise<void> => {
      const fullPayload: Uint8Array = buildTxPayload(
        this.input.path,
        this.input.tx,
      );

      subject.next({
        status: DeviceActionStatus.Pending,
        intermediateValue: {
          requiredUserInteraction: 'Sending transaction data to Ledger',
          progress: 0,
        },
      });

      if (isCancelled) {
        subject.next({ status: DeviceActionStatus.Stopped });
        subject.complete();
        return;
      }

      if (fullPayload.length <= MAX_APDU_PAYLOAD_SIZE) {
        subject.next({
          status: DeviceActionStatus.Pending,
          intermediateValue: {
            requiredUserInteraction:
              'Review and approve transaction on Ledger screen',
            progress: 100,
          },
        });

        const result: CommandResult<Uint8Array, KadenaCommandErrorCode> =
          await api.sendCommand(
            new SignTxCommand({
              path: this.input.path,
              tx: this.input.tx,
              p1: P1_LAST_CHUNK,
            }),
          );

        if (isCancelled) {
          subject.next({ status: DeviceActionStatus.Stopped });
          subject.complete();
          return;
        }

        if (isSuccessCommandResult(result)) {
          subject.next({
            status: DeviceActionStatus.Completed,
            output: result.data,
          });
          subject.complete();
          return;
        }
        subject.next({
          status: DeviceActionStatus.Error,
          error: result.error,
        });
        subject.complete();
        return;
      }

      // Multi-chunk transmission
      let offset: number = 0;
      while (offset < fullPayload.length) {
        if (isCancelled) {
          subject.next({ status: DeviceActionStatus.Stopped });
          subject.complete();
          return;
        }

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

        const progressPercent: number = Math.round(
          (offset / fullPayload.length) * 100,
        );
        subject.next({
          status: DeviceActionStatus.Pending,
          intermediateValue: {
            requiredUserInteraction: isLastChunk
              ? 'Review and approve transaction on Ledger screen'
              : 'Streaming transaction data...',
            progress: progressPercent,
          },
        });

        const apdu: Apdu = new ApduBuilder({
          cla: CLA_KADENA,
          ins: INS_SIGN_TX,
          p1,
          p2: 0x00,
        })
          .addBufferToData(chunkData)
          .build();

        const apduResponse: Either<DmkError, ApduResponse> = await api.sendApdu(
          apdu.getRawApdu(),
        );

        if (isCancelled) {
          subject.next({
            status: DeviceActionStatus.Stopped,
          });
          subject.complete();
          return;
        }

        if (apduResponse.isLeft()) {
          subject.next({
            status: DeviceActionStatus.Error,
            error: apduResponse.extract(),
          });
          subject.complete();
          return;
        }

        const data: ApduResponse = apduResponse.extract() as ApduResponse;

        if (isLastChunk) {
          const command: SignTxCommand = new SignTxCommand({
            path: this.input.path,
            tx: this.input.tx,
          });

          const parsed: CommandResult<Uint8Array, KadenaCommandErrorCode> =
            command.parseResponse(data);

          if (isSuccessCommandResult(parsed)) {
            subject.next({
              status: DeviceActionStatus.Completed,
              output: parsed.data,
            });
            subject.complete();
            return;
          }
          subject.next({
            status: DeviceActionStatus.Error,
            error: parsed.error,
          });
          subject.complete();
          return;
        }

        offset += chunkSize;
      }
    };

    queueMicrotask((): void => {
      run().catch((err: Error): void => {
        subject.next({
          status: DeviceActionStatus.Error,
          error: {
            _tag: 'UnexpectedError',
            message: err.message,
          },
        });
        subject.complete();
      });
    });

    return {
      observable: subject.asObservable() as Observable<any>,
      cancel: (): void => {
        isCancelled = true;
      },
    };
  }
}
