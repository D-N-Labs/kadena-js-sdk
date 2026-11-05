import { ApduResponse } from '@ledgerhq/device-management-kit';
import { describe, expect, test } from 'vitest';
import {
  handleKadenaApduError,
  KadenaCommandError,
  normalizeKadenaError,
} from '../errors';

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

  test('handleKadenaApduError maps Kadena status codes to KadenaCommandError', (): void => {
    const rejectApdu = new ApduResponse({
      data: new Uint8Array(0),
      statusCode: new Uint8Array([0x69, 0x85]),
    });
    const rejectErr: KadenaCommandError = handleKadenaApduError(rejectApdu);
    expect(rejectErr instanceof KadenaCommandError).toBeTruthy();
    expect(rejectErr.errorCode).toBe('6985');
    expect(rejectErr.message).toContain('rejected');

    const reject6901Apdu = new ApduResponse({
      data: new Uint8Array(0),
      statusCode: new Uint8Array([0x69, 0x01]),
    });
    const reject6901Err: KadenaCommandError =
      handleKadenaApduError(reject6901Apdu);
    expect(reject6901Err instanceof KadenaCommandError).toBeTruthy();
    expect(reject6901Err.errorCode).toBe('6901');
    expect(reject6901Err.message).toContain('rejected');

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

  test('handleKadenaApduError wraps unknown status codes in KadenaCommandError', (): void => {
    const error: KadenaCommandError = handleKadenaApduError(
      new ApduResponse({
        data: new Uint8Array(0),
        statusCode: new Uint8Array([0xaa, 0xbb]),
      }),
    );
    expect(error).toBeInstanceOf(KadenaCommandError);
    expect(error.errorCode).toBe('5223');
    expect(error._tag).toBeDefined();
  });

  test('normalizeKadenaError normalizes known and unknown errors into KadenaCommandError instances', (): void => {
    const existing = new KadenaCommandError({
      errorCode: '6985',
      message: 'Existing instance',
    });
    expect(normalizeKadenaError(existing)).toBe(existing);

    const known: KadenaCommandError = normalizeKadenaError({
      errorCode: '6985',
    });
    expect(known).toBeInstanceOf(KadenaCommandError);
    expect(known.errorCode).toBe('6985');
    expect(known.message).toContain('rejected');

    const unknownCode: KadenaCommandError = normalizeKadenaError({
      errorCode: '9999',
      message: 'Device status 9999',
    });
    expect(unknownCode).toBeInstanceOf(KadenaCommandError);
    expect(unknownCode.errorCode).toBe('5223');
    expect(unknownCode.message).toBe('Device status 9999');

    const genericErr: KadenaCommandError = normalizeKadenaError(
      new Error('something bad'),
    );
    expect(genericErr).toBeInstanceOf(KadenaCommandError);
    expect(genericErr.errorCode).toBe('5223');
    expect(genericErr.message).toBe('something bad');

    const nonObjectErr: KadenaCommandError = normalizeKadenaError(null);
    expect(nonObjectErr).toBeInstanceOf(KadenaCommandError);
    expect(nonObjectErr.errorCode).toBe('5223');
    expect(nonObjectErr.message).toBe('Unknown error');
  });
});
