import {
  type Apdu,
  ApduBuilder,
  ApduParser,
  type ApduResponse,
  type CommandResult,
  CommandResultFactory,
  type GetAppAndVersionResponse,
} from '@ledgerhq/device-management-kit';
import type { KadenaCommandErrorCode } from '../errors';
import { KadenaCommandError } from '../errors';
import { BaseKadenaCommand } from './BaseKadena.command';

export class GetAppAndVersionCommand extends BaseKadenaCommand<
  GetAppAndVersionResponse,
  void
> {
  public readonly name: string = 'GetAppAndVersionCommand';

  constructor() {
    super(undefined as void);
  }

  public getApdu(): Apdu {
    return new ApduBuilder({
      cla: 0xb0,
      ins: 0x01,
      p1: 0x00,
      p2: 0x00,
    }).build();
  }

  protected parseData(
    _data: Uint8Array,
    response: ApduResponse,
  ): CommandResult<GetAppAndVersionResponse, KadenaCommandErrorCode> {
    const parser: ApduParser = new ApduParser(response);
    const format: number = parser.extract8BitUInt();

    if (format !== 1) {
      return CommandResultFactory({
        error: new KadenaCommandError({
          errorCode: '6a80',
          message: 'getAppAndVersion: format not supported',
        }),
      });
    }

    const name: string = parser.encodeToString(parser.extractFieldLVEncoded());
    const version: string = parser.encodeToString(
      parser.extractFieldLVEncoded(),
    );

    if (parser.getUnparsedRemainingLength() === 0) {
      return CommandResultFactory({
        data: { name, version },
      });
    }

    const flags: Uint8Array = parser.extractFieldLVEncoded();
    return CommandResultFactory({
      data: { name, version, flags },
    });
  }
}

export { GetAppAndVersionCommand as GetVersionCommand };
