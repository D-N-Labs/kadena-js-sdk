import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IScheme, IWatchAccount } from '@dn-labs/wallet-sdk';
import { Account } from '../Account';

export class WatchAccountBuilder {
  private _publicKey?: HexString;
  #scheme?: IScheme;

  public setPublicKey(publicKey: HexString): this {
    this._publicKey = publicKey;
    return this;
  }

  public setScheme(scheme: IScheme): this {
    this.#scheme = scheme;
    return this;
  }

  public build(): IWatchAccount {
    if (!this._publicKey) {
      throw new Error('publicKey is required.');
    }
    if (!this.#scheme) {
      throw new Error('scheme is required.');
    }

    const address: string = this.#scheme.getAddress(this._publicKey);

    return new Account({
      type: 'watch',
      publicKey: this._publicKey,
      address,
      index: NaN,
      scheme: this.#scheme,
    }) as IWatchAccount;
  }
}
