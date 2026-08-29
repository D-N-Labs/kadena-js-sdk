import {
  entropyToMnemonic as bip39EntropyToMnemonic,
  generateMnemonic as bip39GenerateMnemonic,
  mnemonicToEntropy as bip39MnemonicToEntropy,
  mnemonicToSeed as bip39MnemonicToSeed,
  validateMnemonic as bip39ValidateMnemonic,
} from '@scure/bip39';

import { englishWordlist } from './wordlists';

/**
 * Validates a BIP-39 mnemonic against a wordlist (defaults to English).
 */
export const validateMnemonic = (
  mnemonic: string,
  wordlist: string[] = englishWordlist,
): boolean => bip39ValidateMnemonic(mnemonic, wordlist);

/**
 * Generates a random BIP-39 mnemonic string.
 */
export const generateMnemonic = (
  wordlist: string[] = englishWordlist,
  strength: 128 | 256 = 128,
): string => bip39GenerateMnemonic(wordlist, strength);

/**
 * Asynchronously derives a 512-bit binary seed from a BIP-39 mnemonic and optional passphrase.
 */
export const mnemonicToSeed = async (
  mnemonic: string,
  password?: string,
): Promise<Uint8Array> => bip39MnemonicToSeed(mnemonic, password);

/**
 * Converts a BIP-39 mnemonic back into its raw entropy binary representation.
 */
export const mnemonicToEntropy = (
  mnemonic: string,
  wordlist: string[] = englishWordlist,
): Uint8Array => bip39MnemonicToEntropy(mnemonic, wordlist);

/**
 * Converts raw entropy bytes into a BIP-39 mnemonic string.
 */
export const entropyToMnemonic = (
  entropy: Uint8Array,
  wordlist: string[] = englishWordlist,
): string => bip39EntropyToMnemonic(entropy, wordlist);

export { englishWordlist };
