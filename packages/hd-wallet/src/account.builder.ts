import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair, IScheme, SignerFn } from '@dn-labs/kadena-types/wallet';
import { Account } from './Account';

export class AccountBuilder {
  private _publicKey?: HexString;
  private _index?: number;
  #scheme?: IScheme;
  #keyPair?: IKeyPair;
  #signer?: SignerFn;

  public setPublicKey(publicKey: HexString): this {
    this._publicKey = publicKey;
    return this;
  }

  public setIndex(index: number): this {
    this._index = index;
    return this;
  }

  public setScheme(scheme: IScheme): this {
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

  public setSigner(signer: SignerFn): this {
    this.#signer = signer;
    return this;
  }

  public build(): Account {
    if (!this._publicKey) {
      throw new Error('AccountBuilder: publicKey is required.');
    }
    if (!this.#scheme) {
      throw new Error('AccountBuilder: scheme is required.');
    }

    const index: number = this._index ?? 0;
    const address: string = this.#scheme.getAddress(this._publicKey);

    return new Account({
      publicKey: this._publicKey,
      address,
      index,
      scheme: this.#scheme,
      keyPair: this.#keyPair,
      signer: this.#signer,
    });
  }
}
