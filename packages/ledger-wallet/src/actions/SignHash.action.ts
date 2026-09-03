import {
  type CommandResult,
  type DeviceActionIntermediateValue,
  type InternalApi,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import { SignHashCommand } from '../commands';
import { type KadenaCommandErrorCode } from '../errors';
import {
  type ActionExecutionContext,
  BaseDeviceAction,
} from './BaseDevice.action';

export interface SignHashActionInput {
  readonly path: string;
  readonly hash: Uint8Array;
}

export interface SignHashIntermediateValue extends DeviceActionIntermediateValue {
  readonly requiredUserInteraction: string;
}

export class SignHashAction extends BaseDeviceAction<
  Uint8Array,
  SignHashActionInput,
  SignHashIntermediateValue
> {
  constructor(input: SignHashActionInput) {
    super(input);
  }

  protected async executeStep(
    api: InternalApi,
    context: ActionExecutionContext<SignHashIntermediateValue>,
  ): Promise<Uint8Array> {
    context.emitIntermediate({
      requiredUserInteraction: 'Review and sign hash on Ledger screen',
    });

    const result: CommandResult<Uint8Array, KadenaCommandErrorCode> =
      await api.sendCommand(
        new SignHashCommand({
          path: this.input.path,
          hash: this.input.hash,
        }),
      );

    if (!isSuccessCommandResult(result)) {
      throw result.error;
    }

    return result.data;
  }
}
