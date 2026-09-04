import {
  ApduParser,
  ApduResponse,
  type CommandErrorArgs,
  type CommandErrors,
  DeviceExchangeError,
  GlobalCommandErrorHandler,
  InvalidArgumentError,
  InvalidResponseFormatError,
  InvalidStatusWordError,
  isCommandErrorCode,
  UnknownDeviceExchangeError,
} from '@ledgerhq/device-management-kit';

export type KadenaCommandErrorCode =
  | '6985'
  | '6984'
  | '6a80'
  | '6982'
  | '5515'
  | '6700'
  | '6b00'
  | '6d00'
  | '6e00'
  | '5501'
  | '5502'
  | '5223';

export const KADENA_COMMAND_ERRORS: CommandErrors<KadenaCommandErrorCode> = {
  '6985': {
    message: 'User rejected the request on the Ledger device.',
    tag: 'LedgerUserRejectedError',
  },
  '6984': {
    message: 'Invalid data sent to the Ledger device.',
    tag: 'LedgerDataInvalidError',
  },
  '6a80': {
    message: 'Bad parameter sent to the Ledger device.',
    tag: 'LedgerInvalidParameterError',
  },
  '6982': {
    message: 'Conditions not satisfied on the Ledger device.',
    tag: 'LedgerConditionsNotSatisfiedError',
  },
  '5515': {
    message: 'Ledger device is locked. Please unlock it with your PIN.',
    tag: 'LedgerDeviceLockedError',
  },
  '6700': {
    message: 'Incorrect APDU payload length.',
    tag: 'LedgerWrongLengthError',
  },
  '6b00': {
    message: 'Incorrect P1/P2 parameters.',
    tag: 'LedgerWrongP1P2Error',
  },
  '6d00': {
    message: 'Instruction not supported by the Kadena Ledger app.',
    tag: 'LedgerInstructionNotSupportedError',
  },
  '6e00': {
    message: 'Kadena app is not open on the Ledger device.',
    tag: 'LedgerAppNotOpenError',
  },
  '5501': {
    message: 'User rejected the request on the Ledger device.',
    tag: 'LedgerUserRejectedError',
  },
  '5502': {
    message: 'PIN is not set on the Ledger device.',
    tag: 'LedgerPinNotSetError',
  },
  '5223': {
    message: 'Ledger device internal error.',
    tag: 'LedgerInternalError',
  },
};

export class KadenaCommandError extends DeviceExchangeError<KadenaCommandErrorCode> {
  constructor(
    args: CommandErrorArgs<KadenaCommandErrorCode> & { tag?: string },
  ) {
    super({
      tag: args.tag ?? 'KadenaCommandError',
      errorCode: args.errorCode,
      message: args.message,
      originalError: args.originalError,
    });
  }

  public override toString(): string {
    return this.message;
  }
}

export function handleKadenaApduError(
  response: ApduResponse,
): KadenaCommandError {
  const parser: ApduParser = new ApduParser(response);
  const code: string = parser.encodeToHexaString(response.statusCode);

  if (isCommandErrorCode(code, KADENA_COMMAND_ERRORS)) {
    const errorDef = KADENA_COMMAND_ERRORS[code];
    return new KadenaCommandError({
      errorCode: code,
      message: errorDef.message,
      tag: errorDef.tag,
    });
  }

  return GlobalCommandErrorHandler.handle(response) as KadenaCommandError;
}

export function normalizeKadenaError(
  err:
    | KadenaCommandError
    | DeviceExchangeError<unknown | void>
    | InvalidResponseFormatError
    | InvalidStatusWordError
    | InvalidArgumentError
    | UnknownDeviceExchangeError,
): KadenaCommandError {
  if (
    err &&
    typeof err === 'object' &&
    'errorCode' in err &&
    typeof (err as { errorCode: unknown }).errorCode === 'string'
  ) {
    const code: string = (err as { errorCode: string }).errorCode;
    if (isCommandErrorCode(code, KADENA_COMMAND_ERRORS)) {
      const errorDef = KADENA_COMMAND_ERRORS[code];
      return new KadenaCommandError({
        errorCode: code,
        message: errorDef.message,
        tag: errorDef.tag,
        originalError: err,
      });
    }
  }
  return new KadenaCommandError({
    errorCode: '5223',
    message: 'Unknown error',
    originalError: err,
  });
}
