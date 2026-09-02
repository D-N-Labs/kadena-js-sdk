import { ApduResponse } from '@ledgerhq/device-management-kit';
import { describe, expect, test } from 'vitest';
import {
  SW_BAD_PARAM,
  SW_CLA_NOT_SUPPORTED,
  SW_CONDITIONS_NOT_SATISFIED,
  SW_DEVICE_LOCKED,
  SW_INS_NOT_SUPPORTED,
  SW_USER_REJECTED,
  SW_WRONG_LENGTH,
  SW_WRONG_P1P2,
} from '../constants';
import {
  handleKadenaApduError,
  KadenaCommandError,
  LedgerAppNotOpenError,
  LedgerDeviceLockedError,
  LedgerError,
  LedgerInstructionNotSupportedError,
  LedgerInvalidParameterError,
  LedgerUserRejectedError,
  mapStatusWordToError,
} from '../errors';

describe('Ledger Errors', (): void => {
  test('maps SW_USER_REJECTED to LedgerUserRejectedError', (): void => {
    const error: LedgerError = mapStatusWordToError(SW_USER_REJECTED);
    expect(error).toBeInstanceOf(LedgerUserRejectedError);
    expect(error).toBeInstanceOf(LedgerError);
    expect(error.statusCode).toBe(SW_USER_REJECTED);
    expect(error.message).toContain('rejected');
  });

  test('maps SW_CLA_NOT_SUPPORTED to LedgerAppNotOpenError', (): void => {
    const error: LedgerError = mapStatusWordToError(SW_CLA_NOT_SUPPORTED);
    expect(error).toBeInstanceOf(LedgerAppNotOpenError);
    expect(error.statusCode).toBe(SW_CLA_NOT_SUPPORTED);
    expect(error.message).toContain('not open');
  });

  test('maps SW_DEVICE_LOCKED to LedgerDeviceLockedError', (): void => {
    const error: LedgerError = mapStatusWordToError(SW_DEVICE_LOCKED);
    expect(error).toBeInstanceOf(LedgerDeviceLockedError);
    expect(error.statusCode).toBe(SW_DEVICE_LOCKED);
    expect(error.message).toContain('locked');
  });

  test('maps SW_BAD_PARAM to LedgerInvalidParameterError', (): void => {
    const error: LedgerError = mapStatusWordToError(SW_BAD_PARAM);
    expect(error).toBeInstanceOf(LedgerInvalidParameterError);
    expect(error.statusCode).toBe(SW_BAD_PARAM);
  });

  test('maps SW_INS_NOT_SUPPORTED to LedgerInstructionNotSupportedError', (): void => {
    const error: LedgerError = mapStatusWordToError(SW_INS_NOT_SUPPORTED);
    expect(error).toBeInstanceOf(LedgerInstructionNotSupportedError);
    expect(error.statusCode).toBe(SW_INS_NOT_SUPPORTED);
  });

  test('maps SW_WRONG_LENGTH, SW_WRONG_P1P2, and SW_CONDITIONS_NOT_SATISFIED', (): void => {
    const lenErr: LedgerError = mapStatusWordToError(SW_WRONG_LENGTH);
    expect(lenErr).toBeInstanceOf(LedgerError);
    expect(lenErr.statusCode).toBe(SW_WRONG_LENGTH);

    const p1p2Err: LedgerError = mapStatusWordToError(SW_WRONG_P1P2);
    expect(p1p2Err).toBeInstanceOf(LedgerError);
    expect(p1p2Err.statusCode).toBe(SW_WRONG_P1P2);

    const condErr: LedgerError = mapStatusWordToError(
      SW_CONDITIONS_NOT_SATISFIED,
    );
    expect(condErr).toBeInstanceOf(LedgerError);
    expect(condErr.statusCode).toBe(SW_CONDITIONS_NOT_SATISFIED);
  });

  test('maps unknown status codes to generic LedgerError', (): void => {
    const error: LedgerError = mapStatusWordToError(0x6fff);
    expect(error).toBeInstanceOf(LedgerError);
    expect(error.statusCode).toBe(0x6fff);
    expect(error.message).toContain('0x6FFF');
  });

  test('handleKadenaApduError handles known Kadena errors and global fallback', (): void => {
    const kadenaErr = handleKadenaApduError(
      new ApduResponse({
        data: new Uint8Array(0),
        statusCode: new Uint8Array([0x69, 0x85]),
      }),
    );
    expect(kadenaErr).toBeInstanceOf(KadenaCommandError);
    expect(kadenaErr.errorCode).toBe('6985');

    const globalErr = handleKadenaApduError(
      new ApduResponse({
        data: new Uint8Array(0),
        statusCode: new Uint8Array([0x55, 0x01]),
      }),
    );
    expect(globalErr).toBeDefined();
  });
});
