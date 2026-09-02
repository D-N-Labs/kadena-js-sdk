import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  SignatureAlgorithm,
  type IEd25519KeyPair,
  type IKeyPair,
} from '@dn-labs/kadena-types/signing';
import { toHex } from '@dn-labs/kadena-utils/crypto';
import { describe, expect, test, vi } from 'vitest';
import { Account } from '../Account';
import {
  HardwareAccountBuilder,
  HdAccountBuilder,
  WatchAccountBuilder,
} from '../builders';
import {
  CoinType,
  type IHardwareAccount,
  type IHardwareWalletScheme,
  type IHdAccount,
  type IHDWalletScheme,
  type IPathParams,
  type IScheme,
  type IWatchAccount,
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

describe('Account', (): void => {
  test('Hd type account supports sign, getKeyPair, and verify', async (): Promise<void> => {
    const scheme: IScheme = createMockScheme();
    const keyPair: IEd25519KeyPair = {
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: dummyPublicKey,
      secretKey: dummySecretKey,
    };
    const mockSig: Uint8Array = new Uint8Array(64).fill(2);

    const account = new Account({
      type: 'hd',
      publicKey: dummyPublicKey,
      address: `k:${dummyPublicKey}`,
      index: 0,
      scheme,
      signer: async (): Promise<Uint8Array> => mockSig,
      exportKeyPair: (): IEd25519KeyPair => keyPair,
    });

    expect(account.type).toBe('hd');
    expect(account.publicKey).toBe(dummyPublicKey);
    expect(account.address).toBe(`k:${dummyPublicKey}`);
    expect(account.index).toBe(0);
    expect(account.scheme).toBe(scheme);

    const exported: IKeyPair = account.getKeyPair();
    expect(exported).toEqual(keyPair);

    const signature: Uint8Array = await account.sign('test');
    expect(signature).toEqual(mockSig);

    const isValid: boolean = account.verify('test', mockSig);
    expect(isValid).toBeTruthy();
    expect(scheme.verify).toHaveBeenCalled();
  });

  test('hardware type account supports sign and verify, but throws on getKeyPair', async (): Promise<void> => {
    const scheme: IScheme = createMockScheme();
    const mockSig: Uint8Array = new Uint8Array(64).fill(3);

    const account = new Account({
      type: 'hardware',
      publicKey: dummyPublicKey,
      address: `k:${dummyPublicKey}`,
      index: 1,
      scheme,
      signer: async (): Promise<Uint8Array> => mockSig,
    });

    expect(account.type).toBe('hardware');
    expect(account.index).toBe(1);

    expect((): IKeyPair => account.getKeyPair()).toThrow(
      'Account does not have an exportable keypair (type: hardware).',
    );

    const signature: Uint8Array = await account.sign('payload');
    expect(signature).toEqual(mockSig);
    expect(account.verify('payload', mockSig)).toBeTruthy();
  });

  test('watch-only type account supports verify, but throws on sign and getKeyPair', async (): Promise<void> => {
    const scheme: IScheme = createMockScheme();
    const mockSig: Uint8Array = new Uint8Array(64).fill(4);

    const account = new Account({
      type: 'watch',
      publicKey: dummyPublicKey,
      address: `k:${dummyPublicKey}`,
      index: 2,
      scheme,
    });

    expect(account.type).toBe('watch');

    expect((): IKeyPair => account.getKeyPair()).toThrow(
      'Account does not have an exportable keypair (type: watch).',
    );

    await expect(account.sign('payload')).rejects.toThrow(
      'Account cannot sign (type: watch).',
    );

    expect(account.verify('payload', mockSig)).toBeTruthy();
  });
});

describe('HdAccountBuilder', () => {
  test('builds a hd account and auto-derives address and publicKey', async (): Promise<void> => {
    const scheme: IHDWalletScheme = createMockHDScheme();
    const keyPair: IEd25519KeyPair = {
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: dummyPublicKey,
      secretKey: dummySecretKey,
    };

    const account: IHdAccount = new HdAccountBuilder()
      .setScheme(scheme)
      .setKeyPair(keyPair)
      .setIndex(3)
      .build();

    expect(account.type).toBe('hd');
    expect(account.publicKey).toBe(dummyPublicKey);
    expect(account.address).toBe(`k:${dummyPublicKey}`);
    expect(account.index).toBe(3);
    expect(account.getKeyPair()).toEqual(keyPair);

    await account.sign('payload');
    expect(scheme.sign).toHaveBeenCalledWith('payload', keyPair);
  });

  test('builds a hd account with explicit publicKey and default index 0', (): void => {
    const scheme: IHDWalletScheme = createMockHDScheme();
    const keyPair: IEd25519KeyPair = {
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: dummyPublicKey,
      secretKey: dummySecretKey,
    };

    const account: IHdAccount = new HdAccountBuilder()
      .setPublicKey(dummyPublicKey)
      .setScheme(scheme)
      .setKeyPair(keyPair)
      .build();

    expect(account.index).toBe(0);
    expect(account.publicKey).toBe(dummyPublicKey);
  });

  test('validates required fields', (): void => {
    expect((): IHdAccount => new HdAccountBuilder().build()).toThrow(
      'scheme is required.',
    );

    const scheme: IHDWalletScheme = createMockHDScheme();
    expect((): IHdAccount =>
      new HdAccountBuilder().setScheme(scheme).build(),
    ).toThrow('keyPair is required.');

    const builder: HdAccountBuilder = new HdAccountBuilder().setScheme(scheme);

    builder.setKeyPair({
      algorithm: SignatureAlgorithm.Ed25519,
      publicKey: toHex(''),
      secretKey: dummySecretKey,
    });
    builder.setPublicKey(toHex(''));

    expect((): IHdAccount => builder.build()).toThrow('publicKey is required.');
  });
});

describe('HardwareAccountBuilder', () => {
  test('builds a hardware account with explicit index', async (): Promise<void> => {
    const scheme: IHardwareWalletScheme = createMockHardwareScheme();
    const mockSigner = vi.fn().mockResolvedValue(new Uint8Array(64).fill(5));

    const account: IHardwareAccount = new HardwareAccountBuilder()
      .setScheme(scheme)
      .setPublicKey(dummyPublicKey)
      .setIndex(2)
      .setSigner(mockSigner)
      .build();

    expect(account.type).toBe('hardware');
    expect(account.publicKey).toBe(dummyPublicKey);
    expect(account.address).toBe(`k:${dummyPublicKey}`);
    expect(account.index).toBe(2);

    const sig: Uint8Array = await account.sign('hw-payload');
    expect(sig).toEqual(new Uint8Array(64).fill(5));
    expect(mockSigner).toHaveBeenCalledWith('hw-payload');
  });

  test('builds a hardware account with default index 0', (): void => {
    const scheme: IHardwareWalletScheme = createMockHardwareScheme();
    const mockSigner = vi.fn().mockResolvedValue(new Uint8Array(64).fill(5));

    const account: IHardwareAccount = new HardwareAccountBuilder()
      .setScheme(scheme)
      .setPublicKey(dummyPublicKey)
      .setSigner(mockSigner)
      .build();

    expect(account.index).toBe(0);
  });

  test('validates required fields', (): void => {
    expect((): IHardwareAccount =>
      new HardwareAccountBuilder().build(),
    ).toThrow('publicKey is required.');

    expect((): IHardwareAccount =>
      new HardwareAccountBuilder().setPublicKey(dummyPublicKey).build(),
    ).toThrow('scheme is required.');

    const scheme: IHardwareWalletScheme = createMockHardwareScheme();
    expect((): IHardwareAccount =>
      new HardwareAccountBuilder()
        .setPublicKey(dummyPublicKey)
        .setScheme(scheme)
        .build(),
    ).toThrow('signer is required.');
  });
});

describe('WatchAccountBuilder', (): void => {
  test('builds a watch account', (): void => {
    const scheme: IScheme = createMockScheme();

    const account: IWatchAccount = new WatchAccountBuilder()
      .setScheme(scheme)
      .setPublicKey(dummyPublicKey)
      .build();

    expect(account.type).toBe('watch');
    expect(account.publicKey).toBe(dummyPublicKey);
    expect(account.address).toBe(`k:${dummyPublicKey}`);
    expect(account.index).toBe(NaN);
  });

  test('validates required fields', (): void => {
    expect((): IWatchAccount => new WatchAccountBuilder().build()).toThrow(
      'publicKey is required.',
    );

    expect((): IWatchAccount =>
      new WatchAccountBuilder().setPublicKey(dummyPublicKey).build(),
    ).toThrow('scheme is required.');
  });
});
