import {
  type DeviceAction,
  type DeviceActionIntermediateValue,
  DeviceActionStatus,
  type DmkError,
  type ExecuteDeviceActionReturnType,
  type InternalApi,
} from '@ledgerhq/device-management-kit';
import { Observable, Subject } from 'rxjs';

export interface DeviceActionState<TOutput, TIntermediate> {
  status: DeviceActionStatus;
  output?: TOutput;
  error?: DmkError;
  intermediateValue?: TIntermediate;
}

export interface ActionExecutionContext<TIntermediate> {
  readonly isCancelled: () => boolean;
  readonly emitIntermediate: (intermediateValue: TIntermediate) => void;
}

export abstract class BaseDeviceAction<
  TOutput,
  TInput,
  TIntermediate extends DeviceActionIntermediateValue =
    DeviceActionIntermediateValue,
> implements DeviceAction<TOutput, TInput, DmkError, TIntermediate> {
  public readonly input: TInput;

  constructor(input: TInput) {
    this.input = input;
  }

  public _execute(
    api: InternalApi,
  ): ExecuteDeviceActionReturnType<TOutput, DmkError, TIntermediate> {
    const subject: Subject<DeviceActionState<TOutput, TIntermediate>> =
      new Subject<DeviceActionState<TOutput, TIntermediate>>();
    let isCancelled: boolean = false;

    const context: ActionExecutionContext<TIntermediate> = {
      isCancelled: (): boolean => isCancelled,
      emitIntermediate: (intermediateValue: TIntermediate): void => {
        if (!isCancelled) {
          subject.next({
            status: DeviceActionStatus.Pending,
            intermediateValue,
          });
        }
      },
    };

    const run = async (): Promise<void> => {
      if (isCancelled) {
        subject.next({ status: DeviceActionStatus.Stopped });
        subject.complete();
        return;
      }

      const output: TOutput = await this.executeStep(api, context);

      if (isCancelled) {
        subject.next({ status: DeviceActionStatus.Stopped });
        subject.complete();
        return;
      }

      subject.next({
        status: DeviceActionStatus.Completed,
        output,
      });
      subject.complete();
    };

    queueMicrotask((): void => {
      run().catch((err: unknown): void => {
        if (isCancelled) {
          subject.next({ status: DeviceActionStatus.Stopped });
          subject.complete();
          return;
        }

        const error: DmkError =
          typeof err === 'object' && err !== null && '_tag' in err
            ? (err as DmkError)
            : {
                _tag: 'UnexpectedError',
                message: err instanceof Error ? err.message : String(err),
              };

        subject.next({
          status: DeviceActionStatus.Error,
          error,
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

  protected abstract executeStep(
    api: InternalApi,
    context: ActionExecutionContext<TIntermediate>,
  ): Promise<TOutput>;
}
