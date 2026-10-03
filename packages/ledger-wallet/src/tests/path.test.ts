import { MAX_HARDENED_INDEX } from '@dn-labs/wallet-sdk';
import { describe, expect, test } from 'vitest';
import { serializeBip32Path } from '../path';

describe('serializeBip32Path', (): void => {
  test('serializes standard Kadena derivation paths', (): void => {
    const buffer: Uint8Array = serializeBip32Path("m/44'/626'/0'");
    expect(buffer).toHaveLength(13); // 1 length byte + 3 * 4 bytes

    expect(buffer[0]).toBe(3); // 3 segments

    const view: DataView = new DataView(
      buffer.buffer,
      buffer.byteOffset,
      buffer.byteLength,
    );
    expect(view.getUint32(1, true)).toBe((44 | 0x80000000) >>> 0);
    expect(view.getUint32(5, true)).toBe((626 | 0x80000000) >>> 0);
    expect(view.getUint32(9, true)).toBe((0 | 0x80000000) >>> 0);
  });

  test('serializes paths without leading m/', (): void => {
    const buffer: Uint8Array = serializeBip32Path("44'/626'/5'");
    expect(buffer[0]).toBe(3);
    const view: DataView = new DataView(
      buffer.buffer,
      buffer.byteOffset,
      buffer.byteLength,
    );
    expect(view.getUint32(9, true)).toBe((5 | 0x80000000) >>> 0);
  });

  test('handles alternative hardening suffix "h" and "H"', (): void => {
    const bufH: Uint8Array = serializeBip32Path('m/44h/626h/0h');
    const bufApos: Uint8Array = serializeBip32Path("m/44'/626'/0'");
    expect(bufH).toEqual(bufApos);
  });

  test('serializes unhardened segments properly', (): void => {
    const buffer: Uint8Array = serializeBip32Path('m/44/626/0');
    expect(buffer[0]).toBe(3);
    const view: DataView = new DataView(
      buffer.buffer,
      buffer.byteOffset,
      buffer.byteLength,
    );
    expect(view.getUint32(1, true)).toBe(44);
    expect(view.getUint32(5, true)).toBe(626);
    expect(view.getUint32(9, true)).toBe(0);
  });

  test('serializes maximum safe hardened index', (): void => {
    const buffer: Uint8Array = serializeBip32Path(
      `m/44'/626'/${MAX_HARDENED_INDEX}'`,
    );
    const view: DataView = new DataView(
      buffer.buffer,
      buffer.byteOffset,
      buffer.byteLength,
    );
    expect(view.getUint32(9, true)).toBe(
      (MAX_HARDENED_INDEX | 0x80000000) >>> 0,
    );
  });

  test('rejects empty paths', (): void => {
    expect((): Uint8Array => serializeBip32Path('')).toThrow(
      'Path cannot be empty',
    );
    expect((): Uint8Array => serializeBip32Path('m/')).toThrow(
      'Path cannot be empty',
    );
  });

  test('rejects malformed segments', (): void => {
    expect((): Uint8Array => serializeBip32Path('m/44/abc/0')).toThrow(
      'Invalid BIP-32 path segment',
    );
    expect((): Uint8Array => serializeBip32Path('m/44/-1/0')).toThrow(
      'Invalid BIP-32 path segment',
    );
  });

  test('rejects indices exceeding MAX_HARDENED_INDEX', (): void => {
    expect((): Uint8Array =>
      serializeBip32Path(`m/44'/626'/${MAX_HARDENED_INDEX + 1}'`),
    ).toThrow('Index out of range');
  });

  test('rejects path with more than 10 segments', (): void => {
    const longPath: string = 'm/1/2/3/4/5/6/7/8/9/10/11';
    expect((): Uint8Array => serializeBip32Path(longPath)).toThrow(
      'Invalid BIP-32 derivation path length',
    );
  });
});
