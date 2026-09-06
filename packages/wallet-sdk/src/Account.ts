import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair } from '@dn-labs/kadena-types/signing';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import type {
  AccountType,
  IAccountBase,
  IAccountOptionsBase,
  IHardwareAccount,
  IHardwareAccountOptions,
  IHdAccount,
  IHdAccountOptions,
  IScheme,
  IWatchAccount,
  IWatchAccountOptions,
  SignerFn,
} from './types';

export abstract class AccountBase implements IAccountBase {
  public readonly publicKey: HexString;
  public readonly address: string;
  public readonly index: number;
  public readonly scheme: IScheme;

  constructor(options: IAccountOptionsBase) {
    this.publicKey = options.publicKey;
    this.address = options.address;
    this.index = options.index;
    this.scheme = options.scheme;
  }

  public verify(payload: Uint8Array | string, signature: Uint8Array): boolean {
    const publicKey: Uint8Array = hexToBin(this.publicKey);
    return this.scheme.verify(payload, signature, publicKey);
  }
}

export class HdAccount extends AccountBase implements IHdAccount {
  public readonly type: AccountType = 'hd';
  readonly #signer: SignerFn;
  readonly #exportKeyPair: () => IKeyPair;

  constructor(options: IHdAccountOptions) {
    super(options);
    this.#signer = options.signer;
    this.#exportKeyPair = options.exportKeyPair;
  }

  public getKeyPair(): IKeyPair {
    return this.#exportKeyPair();
  }

  public async sign(payload: Uint8Array | string): Promise<Uint8Array> {
    return this.#signer(payload);
  }
}

export class HardwareAccount extends AccountBase implements IHardwareAccount {
  public readonly type: AccountType = 'hardware';
  readonly #signer: SignerFn;

  constructor(options: IHardwareAccountOptions) {
    super(options);
    this.#signer = options.signer;
  }

  public async sign(payload: Uint8Array | string): Promise<Uint8Array> {
    return this.#signer(payload);
  }
}

export class WatchAccount extends AccountBase implements IWatchAccount {
  public readonly type: AccountType = 'watch';

  constructor(options: IWatchAccountOptions) {
    super(options);
  }
}
