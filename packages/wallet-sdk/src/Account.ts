import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair } from '@dn-labs/kadena-types/signing';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import type {
  AccountOptions,
  AccountType,
  IScheme,
  SignerFn,
} from '@dn-labs/wallet-sdk';

export class Account {
  public readonly publicKey: HexString;
  public readonly address: string;
  public readonly index: number;
  public readonly scheme: IScheme;
  public readonly type: AccountType;

  readonly #signer?: SignerFn;
  readonly #exportKeyPair?: () => IKeyPair;

  constructor(options: AccountOptions) {
    this.publicKey = options.publicKey;
    this.address = options.address;
    this.index = options.index;
    this.scheme = options.scheme;
    this.type = options.type;

    if (options.type === 'hd') {
      this.#signer = options.signer;
      this.#exportKeyPair = options.exportKeyPair;
    } else if (options.type === 'hardware') {
      this.#signer = options.signer;
    }
  }

  public getKeyPair(): IKeyPair {
    if (!this.#exportKeyPair) {
      throw new Error(
        `Account does not have an exportable keypair (type: ${this.type}).`,
      );
    }
    return this.#exportKeyPair();
  }

  public async sign(payload: Uint8Array | string): Promise<Uint8Array> {
    if (!this.#signer) {
      throw new Error(`Account cannot sign (type: ${this.type}).`);
    }
    return this.#signer(payload);
  }

  public verify(payload: Uint8Array | string, signature: Uint8Array): boolean {
    const publicKey: Uint8Array = hexToBin(this.publicKey);
    return this.scheme.verify(payload, signature, publicKey);
  }
}
