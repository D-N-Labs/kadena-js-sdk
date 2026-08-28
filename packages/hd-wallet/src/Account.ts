import type { HexString } from '@dn-labs/kadena-types/encoding';
import type {
  AccountOptions,
  IAccount,
  IKeyPair,
  IScheme,
  SignerFn,
} from '@dn-labs/kadena-types/wallet';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import { AccountBuilder } from './account.builder';

export class Account implements IAccount {
  public readonly publicKey: HexString;
  public readonly address: string;
  public readonly index: number;
  public readonly scheme: IScheme;

  readonly #keyPair?: IKeyPair;
  readonly #signer?: SignerFn;

  constructor(options: AccountOptions) {
    this.publicKey = options.publicKey;
    this.address = options.address;
    this.index = options.index;
    this.scheme = options.scheme;
    this.#keyPair = options.keyPair;
    this.#signer = options.signer;
  }

  public static builder(): AccountBuilder {
    return new AccountBuilder();
  }

  public get canSign(): boolean {
    return Boolean(this.#keyPair?.secretKey ?? this.#signer);
  }

  public get hasPrivateKey(): boolean {
    return Boolean(this.#keyPair?.secretKey);
  }

  public getKeyPair(): IKeyPair | undefined {
    if (!this.#keyPair) return undefined;
    return {
      publicKey: this.#keyPair.publicKey,
      secretKey: this.#keyPair.secretKey,
    };
  }

  public async sign(payload: Uint8Array | string): Promise<Uint8Array> {
    if (this.#signer) {
      return this.#signer(payload);
    }
    if (this.#keyPair?.secretKey) {
      return this.scheme.sign(payload, this.#keyPair);
    }
    throw new Error(
      'Account does not have signing capabilities. No keypair or signer configured.',
    );
  }

  public verify(payload: Uint8Array | string, signature: Uint8Array): boolean {
    const publicKey: Uint8Array = hexToBin(this.publicKey);
    return this.scheme.verify(payload, signature, publicKey);
  }
}
