import type { HexString } from '@dn-labs/kadena-types/encoding';
import type {
  CoinType,
  IAccount,
  IKeyPair,
  IScheme,
  SchemeId,
} from '@dn-labs/kadena-types/wallet';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';

export class Account implements IAccount {
  public readonly publicKey: HexString;
  public readonly address: string;
  public readonly index: number;
  public readonly scheme: SchemeId;
  public readonly coinType: CoinType;

  readonly #keyPair: IKeyPair;
  readonly #targetScheme: IScheme;

  constructor(
    publicKey: HexString,
    address: string,
    index: number,
    scheme: IScheme,
    keyPair: IKeyPair,
  ) {
    this.publicKey = publicKey;
    this.address = address;
    this.index = index;
    this.scheme = scheme.id;
    this.coinType = scheme.coinType;
    this.#targetScheme = scheme;
    this.#keyPair = keyPair;
  }

  public getKeyPair(): IKeyPair {
    return {
      publicKey: this.#keyPair.publicKey,
      secretKey: this.#keyPair.secretKey,
    };
  }

  public sign(payload: Uint8Array): Uint8Array {
    return this.#targetScheme.sign(payload, this.#keyPair);
  }

  public verify(payload: Uint8Array, signature: Uint8Array): boolean {
    const pubKeyBin = hexToBin(this.publicKey);
    return this.#targetScheme.verify(payload, signature, pubKeyBin);
  }
}
