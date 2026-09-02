import {
  type ApduResponse,
  type CommandErrorArgs,
  type CommandErrors,
  DeviceExchangeError,
  GlobalCommandError,
  GlobalCommandErrorHandler,
  isCommandErrorCode,
  type UnknownDeviceExchangeError,
} from '@ledgerhq/device-management-kit';
import {
  SW_BAD_PARAM,
  SW_CLA_NOT_SUPPORTED,
  SW_CONDITIONS_NOT_SATISFIED,
  SW_DATA_INVALID,
  SW_DEVICE_LOCKED,
  SW_INS_NOT_SUPPORTED,
  SW_USER_REJECTED,
  SW_WRONG_LENGTH,
  SW_WRONG_P1P2,
} from './constants';

export type KadenaCommandErrorCode =
  | '6985'
  | '6984'
  | '6a80'
  | '6982'
  | '5515'
  | '6700'
  | '6b00'
  | '6d00'
  | '6e00';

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
} satisfies CommandErrors<KadenaCommandErrorCode>;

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
}

export function handleKadenaApduError(
  response: ApduResponse,
): KadenaCommandError | UnknownDeviceExchangeError | GlobalCommandError {
  const hexCode: string = Array.from(response.statusCode)
    .map((b: number): string => b.toString(16).padStart(2, '0'))
    .join('')
    .toLowerCase();

  if (isCommandErrorCode(hexCode, KADENA_COMMAND_ERRORS)) {
    const errorDef = KADENA_COMMAND_ERRORS[hexCode];
    return new KadenaCommandError({
      errorCode: hexCode,
      message: errorDef.message,
      tag: errorDef.tag,
    });
  }

  return GlobalCommandErrorHandler.handle(response);
}

export class LedgerError extends Error {
  public readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'LedgerError';
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class LedgerUserRejectedError extends LedgerError {
  constructor(message = 'User rejected the request on the Ledger device.') {
    super(message, SW_USER_REJECTED);
    this.name = 'LedgerUserRejectedError';
  }
}

export class LedgerAppNotOpenError extends LedgerError {
  constructor(message = 'Kadena app is not open on the Ledger device.') {
    super(message, SW_CLA_NOT_SUPPORTED);
    this.name = 'LedgerAppNotOpenError';
  }
}

export class LedgerDeviceLockedError extends LedgerError {
  constructor(
    message = 'Ledger device is locked. Please unlock it with your PIN.',
  ) {
    super(message, SW_DEVICE_LOCKED);
    this.name = 'LedgerDeviceLockedError';
  }
}

export class LedgerInvalidParameterError extends LedgerError {
  constructor(message = 'Invalid parameter sent to Ledger device.') {
    super(message, SW_BAD_PARAM);
    this.name = 'LedgerInvalidParameterError';
  }
}

export class LedgerInstructionNotSupportedError extends LedgerError {
  constructor(message = 'Instruction not supported by the Kadena Ledger app.') {
    super(message, SW_INS_NOT_SUPPORTED);
    this.name = 'LedgerInstructionNotSupportedError';
  }
}

export function mapStatusWordToError(
  statusCode: number,
  customMessage?: string,
): LedgerError {
  const hexCode: string = `0x${statusCode.toString(16).toUpperCase()}`;

  switch (statusCode) {
    case SW_USER_REJECTED:
      return new LedgerUserRejectedError(customMessage);
    case SW_CLA_NOT_SUPPORTED:
      return new LedgerAppNotOpenError(customMessage);
    case SW_DEVICE_LOCKED:
      return new LedgerDeviceLockedError(customMessage);
    case SW_BAD_PARAM:
    case SW_DATA_INVALID:
      return new LedgerInvalidParameterError(
        customMessage ??
          `Invalid data/parameter sent to Ledger device (${hexCode}).`,
      );
    case SW_INS_NOT_SUPPORTED:
      return new LedgerInstructionNotSupportedError(customMessage);
    case SW_WRONG_LENGTH:
      return new LedgerError(
        customMessage ?? `Incorrect APDU payload length (${hexCode}).`,
        statusCode,
      );
    case SW_WRONG_P1P2:
      return new LedgerError(
        customMessage ?? `Incorrect P1/P2 parameters (${hexCode}).`,
        statusCode,
      );
    case SW_CONDITIONS_NOT_SATISFIED:
      return new LedgerError(
        customMessage ?? `Conditions not satisfied (${hexCode}).`,
        statusCode,
      );
    default:
      return new LedgerError(
        customMessage ??
          `Ledger device returned error status code: ${hexCode}.`,
        statusCode,
      );
  }
}
