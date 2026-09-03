import {
  type CommandResult,
  type DeviceActionIntermediateValue,
  type InternalApi,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import { GetPublicKeyCommand, type GetPublicKeyResult } from '../commands';
import { type KadenaCommandErrorCode } from '../errors';
import {
  type ActionExecutionContext,
  BaseDeviceAction,
} from './BaseDevice.action';

export interface GetPublicKeyActionInput {
  readonly path: string;
  readonly prompt?: boolean;
}

export interface GetPublicKeyIntermediateValue extends DeviceActionIntermediateValue {
  readonly requiredUserInteraction: string;
}

export class GetPublicKeyAction extends BaseDeviceAction<
  GetPublicKeyResult,
  GetPublicKeyActionInput,
  GetPublicKeyIntermediateValue
> {
  constructor(input: GetPublicKeyActionInput) {
    super(input);
  }

  protected async executeStep(
    api: InternalApi,
    context: ActionExecutionContext<GetPublicKeyIntermediateValue>,
  ): Promise<GetPublicKeyResult> {
    context.emitIntermediate({
      requiredUserInteraction: this.input.prompt
        ? 'Confirm address on Ledger screen'
        : 'Deriving public key',
    });

    const command: GetPublicKeyCommand = new GetPublicKeyCommand({
      path: this.input.path,
      prompt: this.input.prompt,
    });

    const result: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
      await api.sendCommand(command);

    if (!isSuccessCommandResult(result)) {
      throw result.error;
    }

    return result.data;
  }
}
