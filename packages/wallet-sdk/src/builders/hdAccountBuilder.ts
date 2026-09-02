import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair } from '@dn-labs/kadena-types/signing';
import type { IHdAccount, IHDWalletScheme } from '@dn-labs/wallet-sdk';
import { Account } from '../Account';

export class HdAccountBuilder {
  private _publicKey?: HexString;
  private _index?: number;
  #scheme?: IHDWalletScheme;
  #keyPair?: IKeyPair;

  public setPublicKey(publicKey: HexString): this {
    this._publicKey = publicKey;
    return this;
  }

  public setIndex(index: number): this {
    this._index = index;
    return this;
  }

  public setScheme(scheme: IHDWalletScheme): this {
    this.#scheme = scheme;
    return this;
  }

  public setKeyPair(keyPair: IKeyPair): this {
    this.#keyPair = keyPair;
    if (!this._publicKey) {
      this._publicKey = keyPair.publicKey;
    }
    return this;
  }

  public build(): IHdAccount {
    if (!this.#scheme) {
      throw new Error('scheme is required.');
    }
    if (!this.#keyPair) {
      throw new Error('keyPair is required.');
    }
    if (!this._publicKey) {
      throw new Error('publicKey is required.');
    }

    const index: number = this._index ?? 0;
    const address: string = this.#scheme.getAddress(this._publicKey);
    const scheme: IHDWalletScheme = this.#scheme;
    const keyPair: IKeyPair = this.#keyPair;

    return new Account({
      type: 'hd',
      publicKey: this._publicKey,
      address,
      index,
      scheme,
      signer: async (payload: Uint8Array | string): Promise<Uint8Array> => {
        return scheme.sign(payload, keyPair);
      },
      exportKeyPair: (): IKeyPair => ({ ...keyPair }),
    }) as IHdAccount;
  }
}
