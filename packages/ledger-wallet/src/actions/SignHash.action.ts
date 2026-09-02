import {
  type CommandResult,
  type DeviceAction,
  type DeviceActionIntermediateValue,
  DeviceActionStatus,
  type DmkError,
  type ExecuteDeviceActionReturnType,
  type InternalApi,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import { Observable, Subject } from 'rxjs';
import { SignHashCommand } from '../commands';
import type { KadenaCommandErrorCode } from '../errors';

export interface SignHashActionInput {
  readonly path: string;
  readonly hash: Uint8Array;
}

export interface SignHashIntermediateValue extends DeviceActionIntermediateValue {
  readonly requiredUserInteraction: string;
}

export interface SignHashActionOutput {
  status: DeviceActionStatus;
  output?: Uint8Array;
  error?: DmkError;
  intermediateValue?: SignHashIntermediateValue;
}

export class SignHashAction implements DeviceAction<
  Uint8Array,
  SignHashActionInput,
  DmkError,
  SignHashIntermediateValue
> {
  public readonly input: SignHashActionInput;

  constructor(input: SignHashActionInput) {
    this.input = input;
  }

  public _execute(
    api: InternalApi,
  ): ExecuteDeviceActionReturnType<
    Uint8Array,
    DmkError,
    SignHashIntermediateValue
  > {
    const subject: Subject<SignHashActionOutput> =
      new Subject<SignHashActionOutput>();

    let isCancelled: boolean = false;

    const run = async (): Promise<void> => {
      subject.next({
        status: DeviceActionStatus.Pending,
        intermediateValue: {
          requiredUserInteraction: 'Review and sign hash on Ledger screen',
        },
      });

      if (isCancelled) {
        subject.next({ status: DeviceActionStatus.Stopped });
        subject.complete();
        return;
      }

      const result: CommandResult<
        Uint8Array<ArrayBufferLike>,
        KadenaCommandErrorCode
      > = await api.sendCommand(
        new SignHashCommand({
          path: this.input.path,
          hash: this.input.hash,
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
      } else {
        subject.next({
          status: DeviceActionStatus.Error,
          error: result.error,
        });
        subject.complete();
      }
    };

    queueMicrotask((): void => {
      run().catch((err: unknown) => {
        subject.next({
          status: DeviceActionStatus.Error,
          error: {
            _tag: 'UnexpectedError',
            message: err instanceof Error ? err.message : String(err),
          },
        });
        subject.complete();
      });
    });

    return {
      observable: subject.asObservable() as Observable<any>,
      cancel: () => {
        isCancelled = true;
      },
    };
  }
}
