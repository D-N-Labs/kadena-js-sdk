import type { HexString } from '../encoding';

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
