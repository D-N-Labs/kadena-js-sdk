import { ApduResponse } from '@ledgerhq/device-management-kit';
import { describe, expect, test } from 'vitest';
import { handleKadenaApduError, KadenaCommandError } from '../errors';

describe('KadenaCommandError and Ledger GlobalCommandError handling', (): void => {
  test('direct construction with default and explicit tag', (): void => {
    const errDefault = new KadenaCommandError({
      errorCode: '6985',
      message: 'Rejected',
    });
    expect(errDefault._tag).toBe('KadenaCommandError');
    expect(errDefault.errorCode).toBe('6985');
    expect(errDefault instanceof KadenaCommandError).toBeTruthy();

    const errExplicit = new KadenaCommandError({
      errorCode: '6700',
      message: 'Wrong length',
      tag: 'CustomTag',
    });
    expect(errExplicit._tag).toBe('CustomTag');
    expect(errExplicit.errorCode).toBe('6700');
  });

  test('toString returns message', (): void => {
    const err = new KadenaCommandError({
      errorCode: '5515',
      message: 'Ledger device is locked. Please unlock it with your PIN.',
    });
    expect(err.toString()).toBe(
      'Ledger device is locked. Please unlock it with your PIN.',
    );
    expect(String(err)).toBe(
      'Ledger device is locked. Please unlock it with your PIN.',
    );
    expect(`${err}`).toBe(
      'Ledger device is locked. Please unlock it with your PIN.',
    );
  });

  test('GlobalCommandError prototype toString patched to return message', (): void => {
    const genericErr = new KadenaCommandError({
      errorCode: '5515',
      message: 'Device is locked.',
    });
    expect(String(genericErr)).toBe('Device is locked.');
    expect(`${genericErr}`).toBe('Device is locked.');
  });

  test('handleKadenaApduError maps Kadena status codes to KadenaCommandError', (): void => {
    const rejectApdu = new ApduResponse({
      data: new Uint8Array(0),
      statusCode: new Uint8Array([0x69, 0x85]),
    });
    const rejectErr: KadenaCommandError = handleKadenaApduError(rejectApdu);
    expect(rejectErr instanceof KadenaCommandError).toBeTruthy();
    expect(rejectErr.errorCode).toBe('6985');
    expect(rejectErr.message).toContain('rejected');

    const lockedApdu = new ApduResponse({
      data: new Uint8Array(0),
      statusCode: new Uint8Array([0x55, 0x15]),
    });
    const lockedErr: KadenaCommandError = handleKadenaApduError(lockedApdu);
    expect(lockedErr instanceof KadenaCommandError).toBeTruthy();
    expect(lockedErr.errorCode).toBe('5515');
    expect(lockedErr.message).toContain('locked');

    const appNotOpenApdu = new ApduResponse({
      data: new Uint8Array(0),
      statusCode: new Uint8Array([0x6e, 0x00]),
    });
    const appNotOpenErr: KadenaCommandError =
      handleKadenaApduError(appNotOpenApdu);
    expect(appNotOpenErr instanceof KadenaCommandError).toBeTruthy();
    expect(appNotOpenErr.errorCode).toBe('6e00');
    expect(appNotOpenErr.message).toContain('not open');

    const paramErr: KadenaCommandError = handleKadenaApduError(
      new ApduResponse({
        data: new Uint8Array(0),
        statusCode: new Uint8Array([0x6a, 0x80]),
      }),
    );
    expect(paramErr instanceof KadenaCommandError).toBeTruthy();

    const dataErr: KadenaCommandError = handleKadenaApduError(
      new ApduResponse({
        data: new Uint8Array(0),
        statusCode: new Uint8Array([0x69, 0x84]),
      }),
    );
    expect(dataErr instanceof KadenaCommandError).toBeTruthy();

    const condErr: KadenaCommandError = handleKadenaApduError(
      new ApduResponse({
        data: new Uint8Array(0),
        statusCode: new Uint8Array([0x69, 0x82]),
      }),
    );
    expect(condErr instanceof KadenaCommandError).toBeTruthy();
  });

  test('handleKadenaApduError falls back to GlobalCommandErrorHandler on unknown status codes', (): void => {
    const error: KadenaCommandError = handleKadenaApduError(
      new ApduResponse({
        data: new Uint8Array(0),
        statusCode: new Uint8Array([0xaa, 0xbb]),
      }),
    );
    expect(error).toBeDefined();
    expect(error instanceof KadenaCommandError).toBeFalsy();
    expect(error).not.toContain({
      _tag: 'UnknownDeviceExchangeError',
      originalError: { message: 'UnknownError', errorCode: 'aabb' },
      message: 'Unexpected device exchange error happened.',
    });
  });
});
