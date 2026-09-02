import type { HexString } from '@dn-labs/kadena-types/encoding';
import { binToHex, hexToBin } from '../crypto';

export const MIN_ITERATIONS = 10_000;
export const DEFAULT_ITERATIONS = 250_000;

const SALT_LENGTH = 32;
const IV_LENGTH = 12;
const DERIVED_KEY_LENGTH = 256;
const HASH = 'SHA-512';
const ALGORITHM = 'AES-GCM';

export interface KeystoreCipherParams {
  readonly iv: HexString;
}

export interface KeystoreKdfParams {
  readonly dklen: number;
  readonly iterations: number;
  readonly salt: HexString;
  readonly prf: 'sha512';
}

export interface EncryptedKeystore {
  readonly cipher: 'aes-256-gcm';
  readonly ciphertext: HexString;
  readonly cipherparams: KeystoreCipherParams;
  readonly kdf: 'pbkdf2';
  readonly kdfparams: KeystoreKdfParams;
}

export interface KeystoreEncryptOptions {
  readonly iterations?: number;
}

const deriveKey = async (
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number = DEFAULT_ITERATIONS,
): Promise<CryptoKey> => {
  const encoder = new TextEncoder();
  const normalizedPassword: string = password.normalize('NFC');

  const passwordKey: CryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(normalizedPassword),
    {
      name: 'PBKDF2',
    },
    false,
    ['deriveKey'],
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: HASH,
    },
    passwordKey,
    {
      name: ALGORITHM,
      length: DERIVED_KEY_LENGTH,
    },
    false,
    ['encrypt', 'decrypt'],
  );
};

export const encryptKeystore = async (
  secret: string,
  password: string,
  options?: KeystoreEncryptOptions,
): Promise<EncryptedKeystore> => {
  if (!password) {
    throw new Error('Password must not be empty.');
  }

  const encoder = new TextEncoder();
  const plaintext: Uint8Array<ArrayBuffer> = encoder.encode(secret);

  const salt: Uint8Array<ArrayBuffer> = globalThis.crypto.getRandomValues(
    new Uint8Array(SALT_LENGTH),
  );
  const iv: Uint8Array<ArrayBuffer> = globalThis.crypto.getRandomValues(
    new Uint8Array(IV_LENGTH),
  );
  const iterations: number = options?.iterations ?? DEFAULT_ITERATIONS;

  if (iterations < MIN_ITERATIONS) {
    throw new Error(
      `Iterations must be at least ${MIN_ITERATIONS.toLocaleString()}.`,
    );
  }

  const aesKey: CryptoKey = await deriveKey(password, salt, iterations);

  const encryptedBuffer: ArrayBuffer = await globalThis.crypto.subtle.encrypt(
    {
      name: ALGORITHM,
      iv,
    },
    aesKey,
    plaintext,
  );

  return {
    cipher: 'aes-256-gcm',
    ciphertext: binToHex(new Uint8Array(encryptedBuffer)),
    cipherparams: {
      iv: binToHex(iv),
    },
    kdf: 'pbkdf2',
    kdfparams: {
      dklen: DERIVED_KEY_LENGTH / 8,
      iterations,
      salt: binToHex(salt),
      prf: 'sha512',
    },
  };
};

export const decryptKeystore = async (
  keystore: EncryptedKeystore,
  password: string,
): Promise<string> => {
  if (!password) {
    throw new Error('Invalid password or corrupted keystore.');
  }

  validateKeystore(keystore);

  const { salt, iterations } = keystore.kdfparams;
  const { iv } = keystore.cipherparams;

  try {
    const saltBytes: Uint8Array<ArrayBuffer> = hexToBin(salt);
    const ivBytes: Uint8Array<ArrayBuffer> = hexToBin(iv);
    const ciphertext: Uint8Array<ArrayBuffer> = hexToBin(keystore.ciphertext);

    const aesKey: CryptoKey = await deriveKey(password, saltBytes, iterations);

    const decryptedBuffer: ArrayBuffer = await globalThis.crypto.subtle.decrypt(
      {
        name: ALGORITHM,
        iv: ivBytes,
      },
      aesKey,
      ciphertext,
    );

    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    throw new Error('Invalid password or corrupted keystore.');
  }
};

export const changeKeystorePassword = async (
  keystore: EncryptedKeystore,
  oldPassword: string,
  newPassword: string,
  options?: KeystoreEncryptOptions,
): Promise<EncryptedKeystore> => {
  const secret: string = await decryptKeystore(keystore, oldPassword);
  return encryptKeystore(secret, newPassword, options);
};

const validateKeystore = (keystore: EncryptedKeystore): void => {
  if (!keystore) {
    throw new Error('Invalid password or corrupted keystore.');
  }
  if (keystore.cipher !== 'aes-256-gcm') {
    throw new Error(`Unsupported cipher: ${keystore.cipher}`);
  }
  if (keystore.kdf !== 'pbkdf2') {
    throw new Error(`Unsupported KDF: ${keystore.kdf}`);
  }

  const iterations: number = keystore.kdfparams?.iterations;
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new Error('Invalid password or corrupted keystore.');
  }
};
