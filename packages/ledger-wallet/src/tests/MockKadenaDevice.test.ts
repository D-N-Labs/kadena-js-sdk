import { describe, expect, it } from 'vitest';
import {
  CLA_KADENA,
  INS_GET_PUBLIC_KEY,
  INS_GET_VERSION,
  INS_SIGN_HASH,
  INS_SIGN_TRANSFER_TX,
  INS_SIGN_TX,
} from '../constants';
import { MockKadenaDevice } from '../mock';
import { serializeBip32Path } from '../path';

describe('MockKadenaDevice', (): void => {
  it('resets simulator state and history', () => {
    const dev: MockKadenaDevice = new MockKadenaDevice();
    dev.simulateDeviceLocked = true;
    dev.simulateUserRejection = true;
    dev.simulateAppNotOpen = true;
    dev.simulateCustomStatusCode = 0x6700;
    dev.handleApdu(new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x00]));
    expect(dev.history.length).toBe(1);

    dev.reset();
    expect(dev.simulateDeviceLocked).toBe(false);
    expect(dev.simulateUserRejection).toBe(false);
    expect(dev.simulateAppNotOpen).toBe(false);
    expect(dev.simulateCustomStatusCode).toBeUndefined();
    expect(dev.history.length).toBe(0);
  });

  it('handles invalid short APDU and unsupported instructions', (): void => {
    const dev: MockKadenaDevice = new MockKadenaDevice();
    const resShort: Uint8Array = dev.handleApdu(new Uint8Array([0x00, 0x00]));
    expect(resShort).toEqual(new Uint8Array([0x6a, 0x80]));

    const resUnknown: Uint8Array = dev.handleApdu(
      new Uint8Array([0x00, 0x99, 0x00, 0x00, 0x00]),
    );
    expect(resUnknown).toEqual(new Uint8Array([0x6d, 0x00]));
  });

  it('handles raw non-length-prefixed public key and bad params for all instructions', (): void => {
    const dev: MockKadenaDevice = new MockKadenaDevice();
    const pathBuf: Uint8Array = serializeBip32Path("m/44'/626'/0'");

    // Non-length prefixed get public key
    dev.returnLengthPrefixedPublicKey = false;
    const resRawPk: Uint8Array = dev.handleApdu(
      new Uint8Array([
        CLA_KADENA,
        INS_GET_PUBLIC_KEY,
        0,
        0,
        pathBuf.length,
        ...pathBuf,
      ]),
    );
    expect(resRawPk.length).toBe(32 + 2);

    // Bad params for get public key
    const resBadPk: Uint8Array = dev.handleApdu(
      new Uint8Array([CLA_KADENA, INS_GET_PUBLIC_KEY, 0, 0, 2, 1, 2]),
    );
    expect(resBadPk).toEqual(new Uint8Array([0x6a, 0x80]));

    // Bad params for sign hash
    const resBadHash: Uint8Array = dev.handleApdu(
      new Uint8Array([
        CLA_KADENA,
        INS_SIGN_HASH,
        0,
        0,
        10,
        ...new Uint8Array(10),
      ]),
    );
    expect(resBadHash).toEqual(new Uint8Array([0x6a, 0x80]));

    // Bad params for sign tx (P1_LAST_CHUNK 0x80)
    const resBadTx: Uint8Array = dev.handleApdu(
      new Uint8Array([
        CLA_KADENA,
        INS_SIGN_TX,
        0x80,
        0,
        3,
        ...new Uint8Array(3),
      ]),
    );
    expect(resBadTx).toEqual(new Uint8Array([0x6a, 0x80]));

    // Bad params for sign transfer tx (P1_LAST_CHUNK 0x80)
    const resBadTransfer: Uint8Array = dev.handleApdu(
      new Uint8Array([
        CLA_KADENA,
        INS_SIGN_TRANSFER_TX,
        0x80,
        0,
        2,
        ...new Uint8Array(2),
      ]),
    );
    expect(resBadTransfer).toEqual(new Uint8Array([0x6a, 0x80]));

    const resVer: Uint8Array = dev.handleApdu(
      new Uint8Array([CLA_KADENA, INS_GET_VERSION, 0, 0, 0]),
    );
    expect(resVer.length).toBe(3 + 2);
  });
});
