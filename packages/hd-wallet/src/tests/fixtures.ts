import { toHex } from '@dn-labs/kadena-utils/crypto';

export const CHAINWEAVER_MNEMONIC =
  'couch midnight bubble cook hair amount force web age sentence staff follow';

export const VALID_MNEMONIC_12 =
  'coyote utility final warfare thumb symbol mule scale final nominee behave crumble';

export const MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0 =
  'bf8b823fcd53dc04ea45664a976a866ef8b447cabba8722219ab16d4de53a74a';

export const MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_1 =
  '7aa055219b3cc83c7b87389f6d449829270606fff7b22a658876e09849368539';

export const MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_2 =
  '3bee635a2c48c6f7df78efc7e3eea4e59ecb0a1f0271b6ec0d10a3410174fd15';

export const VALID_MNEMONIC_24 =
  'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo vote';

export const MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_0 =
  '9a419f9102b6bb90aed28b78b80785172a5fa015b69a8c498685794014b876b8';

export const MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_1 =
  '2f928e356269b253a7637b39476c7033c4abaebd2e26af5db3af424e52c04e17';

export const MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_2 =
  '34ef8e3c94e4a15f5d925ecb955b8b1cbc3bc64a3777b95622fd21904e7db0c2';

export const INVALID_CHECKSUM_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon';

export const NON_WORDLIST_MNEMONIC =
  'kadena abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

export const MNEMONIC_12_SEED_HEX = toHex(
  'c25de7587bdea3be4b8ebd2030aaa97200fb59e8f7312dd74413041149aa41a1f' +
    '7a4f81c351165c0e2b23893cea489ab00a4f8ca11adfc51d7611e87621e27f6',
);

export const ENCRYPTED_MNEMONIC_12_SEED_HEX = toHex(
  'ac565e1bbe80f140325ba53c8f5c9eb81e3126f701be3cd1889b5e16003b27e7a' +
    '3c59f311a69a845d9ced6db8f8276a0614511b56e18b32a3be6649031cfe840',
);

export const MNEMONIC_24_SEED_HEX = toHex(
  'e28a37058c7f5112ec9e16a3437cf363a2572d70b6ceb3b6965447623d620f14' +
    'd06bb321a26b33ec15fcd84a3b5ddfd5520e230c924c87aaa0d559749e044fef',
);

export const ENCRYPTED_MNEMONIC_24_SEED_HEX = toHex(
  'fb586e7f4e8e19c1c10eb3355ac68e9b6b5885308758acdef9bd740a6a3cded82' +
    '98877ba1b2a0b104b171ac1b03c3ead8354a3b307e65d1d1c8183dcaf7190d9',
);

export const KADENA_ACCOUNT_VECTORS_12: ReadonlyArray<{
  readonly index: number;
  readonly publicKey: string;
  readonly secretKey: string;
  readonly address: string;
}> = [
  {
    index: 0,
    publicKey: MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0,
    secretKey:
      '64b47fc43d5f46c6b33ef3a14ad15afeaf6806cb10f4edd3dfd987ad761093b4',
    address: `k:${MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0}`,
  },
  {
    index: 1,
    publicKey: MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_1,
    secretKey:
      'feb45deba3f7d2ea14ce683e8d99afa23c8d311e69cc20d902c2c3de33be9bc0',
    address: `k:${MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_1}`,
  },
  {
    index: 2,
    publicKey: MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_2,
    secretKey:
      'a2bd7dcfacd70eb88bf03fd1cb9423dcb37d6be976779635f5c69e7f4bb8dd3a',
    address: `k:${MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_2}`,
  },
];

export const KADENA_ACCOUNT_VECTORS_24: ReadonlyArray<{
  readonly index: number;
  readonly publicKey: string;
  readonly secretKey: string;
  readonly address: string;
}> = [
  {
    index: 0,
    publicKey: MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_0,
    secretKey:
      '4c2a503d97838334af4bcd3c3ff6046a34ff7b5af1de5c732f3a1941eaafe354',
    address: `k:${MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_0}`,
  },
  {
    index: 1,
    publicKey: MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_1,
    secretKey:
      '50c1b10bc68fb074374a1ab3a431e082e0245f63fa38a32013cb1f9b7763c647',
    address: `k:${MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_1}`,
  },
  {
    index: 2,
    publicKey: MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_2,
    secretKey:
      'cb54d7fd6fd3d52ad47300d6dec03ddfdc6df4c21afeda59e10811154f69dfd3',
    address: `k:${MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_2}`,
  },
];

export const MAX_HARDENED_INDEX = 2147483647;

export const SLIP10_VECTOR_1_SEED_HEX = toHex(
  '000102030405060708090a0b0c0d0e0f',
);

export const SLIP10_VECTOR_1: ReadonlyArray<{
  readonly path: string;
  readonly secretKey: string;
  readonly publicKey: string;
}> = [
  {
    path: 'm',
    secretKey:
      '2b4be7f19ee27bbf30c667b642d5f4aa69fd169872f8fc3059c08ebae2eb19e7',
    publicKey:
      'a4b2856bfec510abab89753fac1ac0e1112364e7d250545963f135f2a33188ed',
  },
  {
    path: "m/0'",
    secretKey:
      '68e0fe46dfb67e368c75379acec591dad19df3cde26e63b93a8e704f1dade7a3',
    publicKey:
      '8c8a13df77a28f3445213a0f432fde644acaa215fc72dcdf300d5efaa85d350c',
  },
  {
    path: "m/0'/1'",
    secretKey:
      'b1d0bad404bf35da785a64ca1ac54b2617211d2777696fbffaf208f746ae84f2',
    publicKey:
      '1932a5270f335bed617d5b935c80aedb1a35bd9fc1e31acafd5372c30f5c1187',
  },
  {
    path: "m/0'/1'/2'",
    secretKey:
      '92a5b23c0b8a99e37d07df3fb9966917f5d06e02ddbd909c7e184371463e9fc9',
    publicKey:
      'ae98736566d30ed0e9d2f4486a64bc95740d89c7db33f52121f8ea8f76ff0fc1',
  },
  {
    path: "m/0'/1'/2'/2'",
    secretKey:
      '30d1dc7e5fc04c31219ab25a27ae00b50f6fd66622f6e9c913253d6511d1e662',
    publicKey:
      '8abae2d66361c879b900d204ad2cc4984fa2aa344dd7ddc46007329ac76c429c',
  },
  {
    path: "m/0'/1'/2'/2'/1000000000'",
    secretKey:
      '8f94d394a8e8fd6b1bc2f3f49f5c47e385281d5c17e65324b0f62483e37e8793',
    publicKey:
      '3c24da049451555d51a7014a37337aa4e12d41e485abccfa46b47dfb2af54b7a',
  },
];
