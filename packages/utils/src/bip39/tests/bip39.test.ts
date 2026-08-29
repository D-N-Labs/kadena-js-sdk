import { describe, expect, test } from 'vitest';
import {
  englishWordlist,
  entropyToMnemonic,
  generateMnemonic,
  mnemonicToEntropy,
  mnemonicToSeed,
  validateMnemonic,
} from '..';
import {
  INVALID_CHECKSUM_MNEMONIC,
  INVALID_WORD_MNEMONIC,
  VALID_12_WORD_MNEMONIC,
  VALID_24_WORD_MNEMONIC,
} from './fixtures';

describe('BIP-39 Utilities', (): void => {
  describe('validateMnemonic', (): void => {
    test('validates 12 and 24 word English mnemonics', (): void => {
      expect(validateMnemonic(VALID_12_WORD_MNEMONIC)).toBe(true);
      expect(validateMnemonic(VALID_24_WORD_MNEMONIC)).toBe(true);
    });

    test('rejects mnemonics with invalid checksum or unknown words', (): void => {
      expect(validateMnemonic(INVALID_WORD_MNEMONIC)).toBe(false);
      expect(validateMnemonic(INVALID_CHECKSUM_MNEMONIC)).toBe(false);
      expect(validateMnemonic('')).toBe(false);
    });
  });

  describe('generateMnemonic', (): void => {
    test('generates a 12-word mnemonic by default (128 bits)', (): void => {
      const mnemonic: string = generateMnemonic();
      expect(mnemonic.split(' ')).toHaveLength(12);
      expect(validateMnemonic(mnemonic)).toBe(true);
    });

    test('generates a 24-word mnemonic with 256 bits strength', (): void => {
      const mnemonic: string = generateMnemonic(englishWordlist, 256);
      expect(mnemonic.split(' ')).toHaveLength(24);
      expect(validateMnemonic(mnemonic)).toBe(true);
    });
  });

  describe('mnemonicToSeed', (): void => {
    test('derives 64-byte seed asynchronously', async (): Promise<void> => {
      const seed: Uint8Array = await mnemonicToSeed(VALID_12_WORD_MNEMONIC);
      expect(seed).toBeInstanceOf(Uint8Array);
      expect(seed).toHaveLength(64);
    });

    test('applies optional passphrase to produce different seed', async (): Promise<void> => {
      const seed1: Uint8Array = await mnemonicToSeed(VALID_12_WORD_MNEMONIC);
      const seed2: Uint8Array = await mnemonicToSeed(
        VALID_12_WORD_MNEMONIC,
        'passphrase',
      );
      expect(seed1).not.toEqual(seed2);
      expect(seed2).toHaveLength(64);
    });
  });

  describe('entropyToMnemonic & mnemonicToEntropy', (): void => {
    test('128-bit entropy and mnemonic', (): void => {
      const entropy: Uint8Array = mnemonicToEntropy(VALID_12_WORD_MNEMONIC);
      expect(entropy).toHaveLength(16);
      const recovered: string = entropyToMnemonic(entropy);
      expect(recovered).toBe(VALID_12_WORD_MNEMONIC);
    });

    test('256-bit entropy and mnemonic', (): void => {
      const entropy: Uint8Array = mnemonicToEntropy(VALID_24_WORD_MNEMONIC);
      expect(entropy).toHaveLength(32);
      const recovered: string = entropyToMnemonic(entropy);
      expect(recovered).toBe(VALID_24_WORD_MNEMONIC);
    });
  });
});
