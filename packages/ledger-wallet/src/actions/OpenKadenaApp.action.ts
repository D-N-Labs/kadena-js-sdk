import {
  type CommandResult,
  type DeviceAction,
  type DeviceActionIntermediateValue,
  DeviceActionStatus,
  type DmkError,
  type ExecuteDeviceActionReturnType,
  GetAppAndVersionCommand,
  type GetAppAndVersionResponse,
  type InternalApi,
  isSuccessCommandResult,
  OpenAppCommand,
  type OpenAppErrorCodes,
} from '@ledgerhq/device-management-kit';
import { Observable, Subject } from 'rxjs';

export interface OpenKadenaAppIntermediateValue extends DeviceActionIntermediateValue {
  readonly requiredUserInteraction: string;
}

export interface GetPublicKeyActionOutput {
  status: DeviceActionStatus;
  output?: void;
  error?: DmkError;
  intermediateValue?: OpenKadenaAppIntermediateValue;
}

export class OpenKadenaAppAction implements DeviceAction<
  void,
  void,
  DmkError,
  OpenKadenaAppIntermediateValue
> {
  public readonly input: void = undefined;

  public _execute(
    api: InternalApi,
  ): ExecuteDeviceActionReturnType<
    void,
    DmkError,
    OpenKadenaAppIntermediateValue
  > {
    const subject: Subject<GetPublicKeyActionOutput> =
      new Subject<GetPublicKeyActionOutput>();

    let isCancelled: boolean = false;

    const run = async (): Promise<void> => {
      subject.next({
        status: DeviceActionStatus.Pending,
        intermediateValue: {
          requiredUserInteraction: 'Checking if Kadena app is open...',
        },
      });

      if (isCancelled) {
        subject.next({ status: DeviceActionStatus.Stopped });
        subject.complete();
        return;
      }

      const versionResult: CommandResult<GetAppAndVersionResponse> =
        await api.sendCommand(new GetAppAndVersionCommand());

      if (
        isSuccessCommandResult(versionResult) &&
        versionResult.data.name.toLowerCase() === 'kadena'
      ) {
        subject.next({
          status: DeviceActionStatus.Completed,
          output: undefined,
        });
        subject.complete();
        return;
      }

      if (isCancelled) {
        subject.next({ status: DeviceActionStatus.Stopped });
        subject.complete();
        return;
      }

      subject.next({
        status: DeviceActionStatus.Pending,
        intermediateValue: {
          requiredUserInteraction: 'Opening Kadena app on Ledger...',
        },
      });

      const openResult: CommandResult<void, OpenAppErrorCodes> =
        await api.sendCommand(new OpenAppCommand({ appName: 'kadena' }));

      if (isCancelled) {
        subject.next({ status: DeviceActionStatus.Stopped });
        subject.complete();
        return;
      }

      if (isSuccessCommandResult(openResult)) {
        subject.next({
          status: DeviceActionStatus.Completed,
          output: undefined,
        });
        subject.complete();
      } else {
        subject.next({
          status: DeviceActionStatus.Error,
          error: openResult.error,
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
