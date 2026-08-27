import type { HexString } from '@dn-labs/kadena-types/encoding';
import { expect, test } from 'vitest';
import { concatHex, hexToBin, isHex, toHex } from '../hex';

test('should convert hex string to Uint8Array binary object', (): void => {
  const hexString: HexString = toHex(
    '8693e641ae2bbe9ea802c736f42027b03f86afe63cae315e7169c9c496c17332ba54b224d1924dd98403f5c751abdd10de6cd81b0121800bf7bdbdcfaec7388d',
  );

  const actual: Uint8Array = hexToBin(hexString);
  const expected = new Uint8Array([
    134, 147, 230, 65, 174, 43, 190, 158, 168, 2, 199, 54, 244, 32, 39, 176, 63,
    134, 175, 230, 60, 174, 49, 94, 113, 105, 201, 196, 150, 193, 115, 50, 186,
    84, 178, 36, 209, 146, 77, 217, 132, 3, 245, 199, 81, 171, 221, 16, 222,
    108, 216, 27, 1, 33, 128, 11, 247, 189, 189, 207, 174, 199, 56, 141,
  ]);

  expect(expected).toEqual(actual);
});

test('isHex validates hex strings', (): void => {
  expect(isHex('abcd12')).toBeTruthy();
  expect(isHex('abc')).toBeFalsy();
  expect(isHex('zz')).toBeFalsy();
});

test('toHex converts or throws', (): void => {
  expect(toHex('abcd12')).toBe('abcd12');
  expect(() => toHex('invalid')).toThrow('Invalid hex string');
});

test('concatHex concatenates hex strings', (): void => {
  expect(concatHex(toHex('ab'), toHex('cd'))).toBe('abcd');
});
