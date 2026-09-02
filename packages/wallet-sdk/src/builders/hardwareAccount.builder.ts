import type { HexString } from '@dn-labs/kadena-types/encoding';
import type {
  IHardwareAccount,
  IHardwareWalletScheme,
  SignerFn,
} from '@dn-labs/wallet-sdk';
import { Account } from '../Account';

export class HardwareAccountBuilder {
  private _publicKey?: HexString;
  private _index?: number;
  #scheme?: IHardwareWalletScheme;
  #signer?: SignerFn;

  public setPublicKey(publicKey: HexString): this {
    this._publicKey = publicKey;
    return this;
  }

  public setIndex(index: number): this {
    this._index = index;
    return this;
  }

  public setScheme(scheme: IHardwareWalletScheme): this {
    this.#scheme = scheme;
    return this;
  }

  public setSigner(signer: SignerFn): this {
    this.#signer = signer;
    return this;
  }

  public build(): IHardwareAccount {
    if (!this._publicKey) {
      throw new Error('publicKey is required.');
    }
    if (!this.#scheme) {
      throw new Error('scheme is required.');
    }
    if (!this.#signer) {
      throw new Error('signer is required.');
    }

    const index: number = this._index ?? 0;
    const address: string = this.#scheme.getAddress(this._publicKey);

    return new Account({
      type: 'hardware',
      publicKey: this._publicKey,
      address,
      index,
      scheme: this.#scheme,
      signer: this.#signer,
    }) as IHardwareAccount;
  }
}
