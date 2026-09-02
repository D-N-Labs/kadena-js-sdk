import {
  type DeviceAction,
  type DeviceActionIntermediateValue,
  DeviceActionStatus,
  type DmkError,
  type ExecuteDeviceActionReturnType,
  type InternalApi,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import { Observable, Subject } from 'rxjs';
import {
  GetPublicKeyCommand,
  type GetPublicKeyResult,
  PromptPublicKeyCommand,
} from '../commands';

export interface GetPublicKeyActionInput {
  readonly path: string;
  readonly prompt?: boolean;
}

export interface GetPublicKeyIntermediateValue extends DeviceActionIntermediateValue {
  readonly requiredUserInteraction: string;
}

export interface GetPublicKeyActionOutput {
  status: DeviceActionStatus;
  output?: GetPublicKeyResult;
  error?: DmkError;
  intermediateValue?: GetPublicKeyIntermediateValue;
}

export class GetPublicKeyAction implements DeviceAction<
  GetPublicKeyResult,
  GetPublicKeyActionInput,
  DmkError,
  GetPublicKeyIntermediateValue
> {
  public readonly input: GetPublicKeyActionInput;

  constructor(input: GetPublicKeyActionInput) {
    this.input = input;
  }

  public _execute(
    api: InternalApi,
  ): ExecuteDeviceActionReturnType<
    GetPublicKeyResult,
    DmkError,
    GetPublicKeyIntermediateValue
  > {
    const subject: Subject<GetPublicKeyActionOutput> =
      new Subject<GetPublicKeyActionOutput>();

    let isCancelled: boolean = false;

    const run = async (): Promise<void> => {
      subject.next({
        status: DeviceActionStatus.Pending,
        intermediateValue: {
          requiredUserInteraction: this.input.prompt
            ? 'Confirm address on Ledger screen'
            : 'Deriving public key',
        },
      });

      if (isCancelled) {
        subject.next({ status: DeviceActionStatus.Stopped });
        subject.complete();
        return;
      }

      const command: PromptPublicKeyCommand | GetPublicKeyCommand = this.input
        .prompt
        ? new PromptPublicKeyCommand({ path: this.input.path })
        : new GetPublicKeyCommand({ path: this.input.path });

      const result = await api.sendCommand(command);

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

    queueMicrotask(() => {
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
