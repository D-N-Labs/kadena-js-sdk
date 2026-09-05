import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { EncryptedKeystore } from '@dn-labs/kadena-types/wallet';
import { describe, expect, test } from 'vitest';
import { binToHex, hexToBin, toHex } from '../../crypto';
import {
  changeKeystorePassword,
  decryptKeystore,
  DEFAULT_ITERATIONS,
  encryptKeystore,
  MIN_ITERATIONS,
} from '../Keystore';

const VALID_MNEMONIC_12: string =
  'coyote utility final warfare thumb symbol mule scale final nominee behave crumble';

const MNEMONIC_12_SEED_HEX: HexString = toHex(
  'c25de7587bdea3be4b8ebd2030aaa97200fb59e8f7312dd74413041149aa41a1f' +
    '7a4f81c351165c0e2b23893cea489ab00a4f8ca11adfc51d7611e87621e27f6',
);

describe('Keystore Module', (): void => {
  const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
  const password = 'super-secret-password-123';

  describe('encryptKeystore and decryptKeystore', (): void => {
    test('encrypts and decrypts mnemonic string with custom iterations', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
      );

      expect(keystore.cipher).toBe('aes-256-gcm');
      expect(keystore.kdf).toBe('pbkdf2');
      expect(keystore.kdfparams.iterations).toBe(DEFAULT_ITERATIONS);
      expect(keystore.kdfparams.dklen).toBe(32);
      expect(keystore.kdfparams.prf).toBe('sha512');
      expect(hexToBin(keystore.kdfparams.salt).length).toBe(32);
      expect(hexToBin(keystore.cipherparams.iv).length).toBe(12);

      const decrypted: string = await decryptKeystore(keystore, password);
      expect(decrypted).toBe(VALID_MNEMONIC_12);
    });

    test('encrypts with default iterations when options has undefined iterations', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        'short-secret',
        password,
        {},
      );

      expect(keystore.kdfparams.iterations).toBe(DEFAULT_ITERATIONS);

      const decrypted: string = await decryptKeystore(keystore, password);
      expect(decrypted).toBe('short-secret');
    });

    test('encrypts and decrypts raw seed hex string', async (): Promise<void> => {
      const secret: HexString = binToHex(seed);
      const keystore: EncryptedKeystore = await encryptKeystore(
        secret,
        password,
        {
          iterations: 10_000,
        },
      );

      const decrypted: string = await decryptKeystore(keystore, password);
      expect(decrypted).toEqual(secret);
    });

    test('encrypts and decrypts empty secret string', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore('', password, {
        iterations: 10_000,
      });

      const decrypted: string = await decryptKeystore(keystore, password);
      expect(decrypted).toBe('');
    });

    test('encrypts and decrypts unicode and special characters in secret', async (): Promise<void> => {
      const unicodeSecret = 'This is 🔒';
      const keystore: EncryptedKeystore = await encryptKeystore(
        unicodeSecret,
        password,
        {
          iterations: 10_000,
        },
      );

      const decrypted: string = await decryptKeystore(keystore, password);
      expect(decrypted).toBe(unicodeSecret);
    });

    test('normalizes unicode password with NFC for key derivation', async (): Promise<void> => {
      const nfdPassword = 'cafe\u0301';
      const nfcPassword = 'caf\u00e9';

      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        nfdPassword,
        {
          iterations: 10_000,
        },
      );

      const decrypted: string = await decryptKeystore(keystore, nfcPassword);
      expect(decrypted).toBe(VALID_MNEMONIC_12);
    });

    test('rejects empty password on encryption', async (): Promise<void> => {
      await expect(encryptKeystore(VALID_MNEMONIC_12, '')).rejects.toThrow(
        'Password must not be empty.',
      );
    });

    test('rejects iterations below MIN_SAFE_ITERATIONS on encryption', async (): Promise<void> => {
      await expect(
        encryptKeystore(VALID_MNEMONIC_12, password, { iterations: 1 }),
      ).rejects.toThrow(`Iterations must be at least`);
    });

    test('accepts iterations exactly at MIN_SAFE_ITERATIONS', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: MIN_ITERATIONS,
        },
      );

      expect(keystore.kdfparams.iterations).toBe(MIN_ITERATIONS);

      const decrypted: string = await decryptKeystore(keystore, password);
      expect(decrypted).toBe(VALID_MNEMONIC_12);
    });

    test('rejects empty password on decryption', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      await expect(decryptKeystore(keystore, '')).rejects.toThrow(
        'Invalid password or corrupted keystore.',
      );
    });

    test('rejects incorrect password on decryption', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      await expect(decryptKeystore(keystore, 'wrong-password')).rejects.toThrow(
        'Invalid password or corrupted keystore.',
      );
    });

    test('rejects corrupted ciphertext on decryption', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const corruptedKeystore: EncryptedKeystore = {
        ...keystore,
        ciphertext: 'deadbeef' as HexString,
      };

      await expect(
        decryptKeystore(corruptedKeystore, password),
      ).rejects.toThrow('Invalid password or corrupted keystore.');
    });

    test('rejects non-hex ciphertext on decryption', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const corruptedKeystore: EncryptedKeystore = {
        ...keystore,
        ciphertext: 'not-hex' as HexString,
      };

      await expect(
        decryptKeystore(corruptedKeystore, password),
      ).rejects.toThrow('Invalid password or corrupted keystore.');
    });

    test('rejects corrupted iv on decryption', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const corruptedKeystore: EncryptedKeystore = {
        ...keystore,
        cipherparams: {
          iv: toHex('000000000000000000000000'),
        },
      };

      await expect(
        decryptKeystore(corruptedKeystore, password),
      ).rejects.toThrow('Invalid password or corrupted keystore.');
    });

    test('rejects non-hex iv on decryption', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const corruptedKeystore: EncryptedKeystore = {
        ...keystore,
        cipherparams: {
          iv: 'invalid-iv' as HexString,
        },
      };

      await expect(
        decryptKeystore(corruptedKeystore, password),
      ).rejects.toThrow('Invalid password or corrupted keystore.');
    });

    test('rejects corrupted salt on decryption', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const corruptedKeystore: EncryptedKeystore = {
        ...keystore,
        kdfparams: {
          ...keystore.kdfparams,
          salt: '00'.repeat(32) as HexString,
        },
      };

      await expect(
        decryptKeystore(corruptedKeystore, password),
      ).rejects.toThrow('Invalid password or corrupted keystore.');
    });

    test('rejects non-hex salt on decryption', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const corruptedKeystore: EncryptedKeystore = {
        ...keystore,
        kdfparams: {
          ...keystore.kdfparams,
          salt: 'invalid-salt-hex' as HexString,
        },
      };

      await expect(
        decryptKeystore(corruptedKeystore, password),
      ).rejects.toThrow('Invalid password or corrupted keystore.');
    });

    test('rejects malformed keystore missing required params', async (): Promise<void> => {
      const invalidKeystore = {
        cipher: 'aes-256-gcm',
        kdf: 'pbkdf2',
      } as unknown as EncryptedKeystore;

      await expect(decryptKeystore(invalidKeystore, password)).rejects.toThrow(
        'Invalid password or corrupted keystore.',
      );
    });

    test('rejects null or non-object keystore', async (): Promise<void> => {
      await expect(
        decryptKeystore(null as unknown as EncryptedKeystore, password),
      ).rejects.toThrow('Invalid password or corrupted keystore.');
    });

    test('rejects invalid iterations parameter', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const invalidKeystore: EncryptedKeystore = {
        ...keystore,
        kdfparams: {
          ...keystore.kdfparams,
          iterations: -1,
        },
      };

      await expect(decryptKeystore(invalidKeystore, password)).rejects.toThrow(
        'Invalid password or corrupted keystore.',
      );
    });

    test('rejects unsupported cipher', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const invalidCipher = {
        ...keystore,
        cipher: 'des',
      };
      await expect(
        decryptKeystore(
          invalidCipher as unknown as EncryptedKeystore,
          password,
        ),
      ).rejects.toThrow('Unsupported cipher: des');
    });

    test('rejects unsupported KDF', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const invalidKdf = {
        ...keystore,
        kdf: 'scrypt',
      };
      await expect(
        decryptKeystore(invalidKdf as unknown as EncryptedKeystore, password),
      ).rejects.toThrow('Unsupported KDF: scrypt');
    });
  });

  describe('changeKeystorePassword', (): void => {
    test('successfully updates keystore password', async (): Promise<void> => {
      const newPassword = 'brand-new-secure-password-456';
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const updatedKeystore: EncryptedKeystore = await changeKeystorePassword(
        keystore,
        password,
        newPassword,
        {
          iterations: 10_000,
        },
      );

      expect(updatedKeystore.kdfparams.iterations).toBe(10_000);

      const decryptedWithNew: string = await decryptKeystore(
        updatedKeystore,
        newPassword,
      );
      expect(decryptedWithNew).toBe(VALID_MNEMONIC_12);

      await expect(decryptKeystore(updatedKeystore, password)).rejects.toThrow(
        'Invalid password or corrupted keystore.',
      );
    });

    test('updates password without options using default iterations', async (): Promise<void> => {
      const newPassword = 'brand-new-secure-password-456';
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      const updatedKeystore: EncryptedKeystore = await changeKeystorePassword(
        keystore,
        password,
        newPassword,
      );

      expect(updatedKeystore.kdfparams.iterations).toBe(DEFAULT_ITERATIONS);

      const decrypted: string = await decryptKeystore(
        updatedKeystore,
        newPassword,
      );
      expect(decrypted).toBe(VALID_MNEMONIC_12);
    });

    test('rejects change password when old password is incorrect', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      await expect(
        changeKeystorePassword(keystore, 'wrong-old-pwd', 'new-pwd'),
      ).rejects.toThrow('Invalid password or corrupted keystore.');
    });

    test('rejects change password when new password is empty', async (): Promise<void> => {
      const keystore: EncryptedKeystore = await encryptKeystore(
        VALID_MNEMONIC_12,
        password,
        {
          iterations: 10_000,
        },
      );

      await expect(
        changeKeystorePassword(keystore, password, ''),
      ).rejects.toThrow('Password must not be empty.');
    });
  });
});
