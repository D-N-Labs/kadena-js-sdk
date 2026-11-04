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
  | '6986'
  | '6901'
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
  '6986': {
    message: 'User rejected the request on the Ledger device.',
    tag: 'LedgerUserRejectedError',
  },
  '6901': {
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

function hasStringErrorCode(
  value: unknown,
): value is { readonly errorCode: string; readonly message?: unknown } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'errorCode' in value &&
    typeof value.errorCode === 'string'
  );
}

function extractErrorMessage(value: unknown): string {
  if (typeof value === 'object' && value !== null) {
    const baseMessage: string | undefined =
      value instanceof Error && value.message.length > 0
        ? value.message
        : 'message' in value &&
            typeof value.message === 'string' &&
            value.message.length > 0
          ? value.message
          : undefined;

    const nestedError: unknown =
      'originalError' in value ? value.originalError : undefined;
    const nestedMessage: string | undefined =
      nestedError !== undefined && nestedError !== null
        ? extractErrorMessage(nestedError)
        : undefined;

    if (baseMessage !== undefined) {
      if (
        nestedMessage !== undefined &&
        nestedMessage !== 'Unknown error' &&
        !baseMessage.includes(nestedMessage)
      ) {
        return `${baseMessage} (${nestedMessage})`;
      }
      return baseMessage;
    }
    if (nestedMessage !== undefined && nestedMessage !== 'Unknown error') {
      return nestedMessage;
    }
  }
  return 'Unknown error';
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

  const globalError = GlobalCommandErrorHandler.handle(response);
  const baseMessage: string | undefined = globalError.message;
  const message: string = baseMessage
    ? baseMessage.includes(code)
      ? baseMessage
      : `${baseMessage} (0x${code})`
    : `Unexpected APDU status word: 0x${code}`;
  return new KadenaCommandError({
    errorCode: '5223',
    message,
    tag: globalError._tag,
    originalError: globalError,
  });
}

export function normalizeKadenaError(
  err:
    | KadenaCommandError
    | DeviceExchangeError<unknown | void>
    | InvalidResponseFormatError
    | InvalidStatusWordError
    | InvalidArgumentError
    | UnknownDeviceExchangeError
    | unknown,
): KadenaCommandError {
  if (err instanceof KadenaCommandError) {
    return err;
  }
  if (hasStringErrorCode(err)) {
    const code: string = err.errorCode.toLowerCase();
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
    message: extractErrorMessage(err),
    originalError: err,
  });
}
