import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  type IEd25519KeyPair,
  type IKeyPair,
  SignatureAlgorithm,
} from '@dn-labs/kadena-types/signing';
import { toHex } from '@dn-labs/kadena-utils/crypto';
import { describe, expect, test, vi } from 'vitest';
import {
  AccountBase,
  HardwareAccount,
  HdAccount,
  WatchAccount,
} from '../Account';
import {
  createHardwareAccount,
  createHdAccount,
  createWatchAccount,
} from '../accounts';
import {
  CoinType,
  type IHardwareAccount,
  type IHardwareTransport,
  type IHardwareWalletScheme,
  type IHdAccount,
  type IHDWalletScheme,
  type IKeyExportable,
  type IPathParams,
  type IScheme,
  type ISignable,
  type IWatchAccount,
  type SignerFn,
} from '../types';

const dummyPublicKey: HexString = toHex(
  'bf8b823fcd53dc04ea45664a976a866ef8b447cabba8722219ab16d4de53a74a',
);
const dummySecretKey: HexString = toHex(
  '64b47fc43d5f46c6b33ef3a14ad15afeaf6806cb10f4edd3dfd987ad761093b4',
);

const createMockScheme = (): IScheme => ({
  id: 'kadena-slip10',
  coinType: CoinType.Kadena,
  algorithm: SignatureAlgorithm.Ed25519,
  getAddress: (pk: HexString): string => `k:${pk}`,
  buildPath: ({ index }: IPathParams): string => `m/44'/626'/${index}'`,
  validatePath: (path: string): boolean => path.startsWith("m/44'/626'"),
  sign: vi.fn().mockReturnValue(new Uint8Array(64).fill(1)),
  verify: vi.fn().mockReturnValue(true),
});

const createMockHDScheme = (): IHDWalletScheme<SignatureAlgorithm.Ed25519> => {
  const base: IScheme = createMockScheme();
  return {
    ...base,
    algorithm: SignatureAlgorithm.Ed25519,
    deriveKeyPair: vi.fn().mockReturnValue({
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: dummyPublicKey,
      secretKey: dummySecretKey,
    }),
    getAccount: vi.fn(),
  };
};

const createMockHardwareScheme =
  (): IHardwareWalletScheme<SignatureAlgorithm.Ed25519> => {
    const base: IScheme = createMockScheme();
    return {
      ...base,
      algorithm: SignatureAlgorithm.Ed25519,
      deriveKeyPair: vi.fn().mockReturnValue({
        publicKey: dummyPublicKey,
      }),
    };
  };

describe('Account Hierarchy', (): void => {
  test('HdAccount supports sign, getKeyPair, and verify', async (): Promise<void> => {
    const scheme: IScheme = createMockScheme();
    const keyPair: IEd25519KeyPair = {
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: dummyPublicKey,
      secretKey: dummySecretKey,
    };
    const mockSig: Uint8Array = new Uint8Array(64).fill(2);

    const account = new HdAccount({
      type: 'hd',
      publicKey: dummyPublicKey,
      address: `k:${dummyPublicKey}`,
      index: 0,
      scheme,
      signer: async (): Promise<Uint8Array> => mockSig,
      exportKeyPair: (): IEd25519KeyPair => keyPair,
    });

    expect(account).toBeInstanceOf(AccountBase);
    expect(account.type).toBe('hd');
    expect(account.publicKey).toBe(dummyPublicKey);
    expect(account.address).toBe(`k:${dummyPublicKey}`);
    expect(account.index).toBe(0);
    expect(account.scheme).toBe(scheme);

    const exportable: IKeyExportable = account;
    const exported: IKeyPair = exportable.getKeyPair();
    expect(exported).toEqual(keyPair);

    const signable: ISignable = account;
    const signature: Uint8Array = await signable.sign('test');
    expect(signature).toEqual(mockSig);

    const isValid: boolean = account.verify('test', mockSig);
    expect(isValid).toBeTruthy();
    expect(scheme.verify).toHaveBeenCalled();
  });

  test('WatchAccount supports verify', (): void => {
    const scheme: IScheme = createMockScheme();
    const mockSig: Uint8Array = new Uint8Array(64).fill(4);

    const account = new WatchAccount({
      type: 'watch',
      publicKey: dummyPublicKey,
      address: `k:${dummyPublicKey}`,
      index: 2,
      scheme,
    });

    expect(account).toBeInstanceOf(AccountBase);
    expect(account.type).toBe('watch');
    expect(account.verify('payload', mockSig)).toBeTruthy();
  });
});

test('HardwareAccount supports sign and verify', async (): Promise<void> => {
  const scheme: IScheme = createMockScheme();
  const mockSig: Uint8Array = new Uint8Array(64).fill(3);

  const account = new HardwareAccount({
    type: 'hardware',
    publicKey: dummyPublicKey,
    address: `k:${dummyPublicKey}`,
    index: 1,
    scheme,
    signer: async (): Promise<Uint8Array> => mockSig,
  });

  expect(account).toBeInstanceOf(AccountBase);
  expect(account.type).toBe('hardware');
  expect(account.index).toBe(1);

  const signable: ISignable = account;
  const signature: Uint8Array = await signable.sign('payload');
  expect(signature).toEqual(mockSig);
  expect(account.verify('payload', mockSig)).toBeTruthy();
});

describe('createHdAccount', (): void => {
  test('creates an hd account and auto-derives address and publicKey', async (): Promise<void> => {
    const scheme: IHDWalletScheme = createMockHDScheme();
    const keyPair: IEd25519KeyPair = {
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: dummyPublicKey,
      secretKey: dummySecretKey,
    };

    const account: IHdAccount = createHdAccount({
      scheme,
      keyPair,
      index: 3,
    });

    expect(account.type).toBe('hd');
    expect(account.publicKey).toBe(dummyPublicKey);
    expect(account.address).toBe(`k:${dummyPublicKey}`);
    expect(account.index).toBe(3);
    expect(account.getKeyPair()).toEqual(keyPair);

    await account.sign('payload');
    expect(scheme.sign).toHaveBeenCalledWith('payload', keyPair);
  });

  test('creates an hd account with explicit publicKey and default index 0', (): void => {
    const scheme: IHDWalletScheme = createMockHDScheme();
    const keyPair: IEd25519KeyPair = {
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: dummyPublicKey,
      secretKey: dummySecretKey,
    };

    const account: IHdAccount = createHdAccount({
      publicKey: dummyPublicKey,
      scheme,
      keyPair,
    });

    expect(account.index).toBe(0);
    expect(account.publicKey).toBe(dummyPublicKey);
  });

  test('validates required fields', (): void => {
    const scheme: IHDWalletScheme = createMockHDScheme();
    const keyPair: IEd25519KeyPair = {
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: dummyPublicKey,
      secretKey: dummySecretKey,
    };

    expect((): IHdAccount =>
      createHdAccount({
        scheme: undefined as unknown as IHDWalletScheme,
        keyPair,
      }),
    ).toThrow('scheme is required.');

    expect((): IHdAccount =>
      createHdAccount({ scheme, keyPair: undefined as unknown as IKeyPair }),
    ).toThrow('keyPair is required.');

    expect((): IHdAccount =>
      createHdAccount({
        scheme,
        keyPair: {
          algorithm: SignatureAlgorithm.Ed25519,
          publicKey: toHex(''),
          secretKey: dummySecretKey,
        },
        publicKey: toHex(''),
      }),
    ).toThrow('publicKey is required.');
  });
});

describe('createHardwareAccount', (): void => {
  test('creates a hardware account with explicit index', async (): Promise<void> => {
    const scheme: IHardwareWalletScheme<IHardwareTransport> =
      createMockHardwareScheme();
    const mockSigner = vi.fn().mockResolvedValue(new Uint8Array(64).fill(5));

    const account: IHardwareAccount = createHardwareAccount({
      scheme,
      publicKey: dummyPublicKey,
      index: 2,
      signer: mockSigner,
    });

    expect(account.type).toBe('hardware');
    expect(account.publicKey).toBe(dummyPublicKey);
    expect(account.address).toBe(`k:${dummyPublicKey}`);
    expect(account.index).toBe(2);

    const sig: Uint8Array = await account.sign('hw-payload');
    expect(sig).toEqual(new Uint8Array(64).fill(5));
    expect(mockSigner).toHaveBeenCalledWith('hw-payload');
  });

  test('creates a hardware account with default index 0', (): void => {
    const scheme: IHardwareWalletScheme<IHardwareTransport> =
      createMockHardwareScheme();
    const mockSigner = vi.fn().mockResolvedValue(new Uint8Array(64).fill(5));

    const account: IHardwareAccount = createHardwareAccount({
      scheme,
      publicKey: dummyPublicKey,
      signer: mockSigner,
    });

    expect(account.index).toBe(0);
  });

  test('validates required fields', (): void => {
    const scheme: IHardwareWalletScheme<IHardwareTransport> =
      createMockHardwareScheme();
    const mockSigner = vi.fn().mockResolvedValue(new Uint8Array(64).fill(5));

    expect((): IHardwareAccount =>
      createHardwareAccount({
        publicKey: '' as HexString,
        scheme,
        signer: mockSigner,
      }),
    ).toThrow('publicKey is required.');

    expect((): IHardwareAccount =>
      createHardwareAccount({
        publicKey: dummyPublicKey,
        scheme:
          undefined as unknown as IHardwareWalletScheme<IHardwareTransport>,
        signer: mockSigner,
      }),
    ).toThrow('scheme is required.');

    expect((): IHardwareAccount =>
      createHardwareAccount({
        publicKey: dummyPublicKey,
        scheme,
        signer: undefined as unknown as SignerFn,
      }),
    ).toThrow('signer is required.');
  });
});

describe('createWatchAccount', (): void => {
  test('creates a watch account', (): void => {
    const scheme: IScheme = createMockScheme();

    const account: IWatchAccount = createWatchAccount({
      scheme,
      publicKey: dummyPublicKey,
    });

    expect(account.type).toBe('watch');
    expect(account.publicKey).toBe(dummyPublicKey);
    expect(account.address).toBe(`k:${dummyPublicKey}`);
    expect(account.index).toBe(NaN);
  });

  test('validates required fields', (): void => {
    const scheme: IScheme = createMockScheme();

    expect((): IWatchAccount =>
      createWatchAccount({
        publicKey: '' as HexString,
        scheme,
      }),
    ).toThrow('publicKey is required.');

    expect((): IWatchAccount =>
      createWatchAccount({
        publicKey: dummyPublicKey,
        scheme: undefined as unknown as IScheme,
      }),
    ).toThrow('scheme is required.');
  });
});
