import { type IKeyPair } from '@dn-labs/kadena-types/signing';
import {
  englishWordlist,
  mnemonicToSeed,
  validateMnemonic,
} from '@dn-labs/kadena-utils/bip39';
import {
  CoinType,
  type HDWalletCreateOptions,
  type HDWalletDerivationOptions,
  type IAccount,
  type IHDWalletScheme,
  type IPathParams,
  type SchemeId,
} from '@dn-labs/wallet-sdk';
import { KadenaSlip10Scheme } from './schemes';

const createDefaultSchemes = (): IHDWalletScheme[] => [
  new KadenaSlip10Scheme(),
];

export class HDWallet {
  readonly #seed: Uint8Array;
  private readonly _schemes: Map<SchemeId, IHDWalletScheme> = new Map<
    SchemeId,
    IHDWalletScheme
  >();
  private readonly _coinDefaults: Map<CoinType, SchemeId> = new Map<
    CoinType,
    SchemeId
  >();
  private _destroyed: boolean = false;

  private constructor(seed: Uint8Array, schemes: IHDWalletScheme[]) {
    this.#seed = seed;
    for (const scheme of schemes) {
      if (this._schemes.has(scheme.id)) {
        throw new Error(
          `Duplicate scheme registration for scheme ID "${scheme.id}".`,
        );
      }
      this._schemes.set(scheme.id, scheme);
      if (!this._coinDefaults.has(scheme.coinType)) {
        this._coinDefaults.set(scheme.coinType, scheme.id);
      }
    }
  }

  public static async fromMnemonic(
    mnemonic: string,
    options?: HDWalletCreateOptions,
  ): Promise<HDWallet> {
    const password: string | undefined = options?.password;
    const wordlist: string[] = options?.wordlist ?? englishWordlist;
    const targetSchemes: IHDWalletScheme[] =
      options?.schemes ?? createDefaultSchemes();

    if (!validateMnemonic(mnemonic, wordlist)) {
      throw new Error('Invalid mnemonic.');
    }

    const seed: Uint8Array = await mnemonicToSeed(mnemonic, password);
    return new HDWallet(seed, targetSchemes);
  }

  public static fromSeed(
    seed: Uint8Array,
    options?: Pick<HDWalletCreateOptions, 'schemes'>,
  ): HDWallet {
    const targetSchemes: IHDWalletScheme[] =
      options?.schemes ?? createDefaultSchemes();
    return new HDWallet(seed, targetSchemes);
  }

  public getScheme(identifier: SchemeId | CoinType): IHDWalletScheme {
    if (typeof identifier === 'number') {
      const schemeId: SchemeId | undefined = this._coinDefaults.get(identifier);
      if (!schemeId) {
        throw new Error(
          `No Scheme registered for SLIP-44 coinType ${identifier}. ` +
            `Registered coinTypes: ${[...this._coinDefaults.keys()].join(', ')}`,
        );
      }
      return this._schemes.get(schemeId)!;
    }

    const scheme: IHDWalletScheme | undefined = this._schemes.get(identifier);
    if (!scheme) {
      throw new Error(
        `No Scheme registered for identifier "${identifier}". ` +
          `Registered schemes: ${[...this._schemes.keys()].join(', ')}`,
      );
    }
    return scheme;
  }

  public getRegisteredSchemes(): IHDWalletScheme[] {
    return Array.from(this._schemes.values());
  }

  private assertNotDestroyed(): void {
    if (this._destroyed) {
      throw new Error('HD-Wallet already destroyed.');
    }
  }

  private resolveDerivationTarget(options?: HDWalletDerivationOptions): {
    index: number;
    scheme: IHDWalletScheme;
    derivationTarget: string;
  } {
    const index: number = options?.index ?? 0;
    const targetIdentifier: SchemeId | CoinType =
      options?.scheme ?? options?.coinType ?? CoinType.Kadena;
    const scheme: IHDWalletScheme = this.getScheme(targetIdentifier);
    const params: IPathParams = options?.pathParams ?? { index };
    const derivationTarget: string = scheme.buildPath(params);

    return { index, scheme, derivationTarget };
  }

  public getAccount(options?: HDWalletDerivationOptions): IAccount {
    this.assertNotDestroyed();
    const { index, scheme } = this.resolveDerivationTarget(options);
    return scheme.getAccount(this.#seed, index);
  }

  public deriveKeyPair(options?: HDWalletDerivationOptions): IKeyPair {
    this.assertNotDestroyed();
    const { scheme, derivationTarget } = this.resolveDerivationTarget(options);
    return scheme.deriveKeyPair(this.#seed, derivationTarget);
  }

  public async sign(
    payload: Uint8Array | string,
    options?: HDWalletDerivationOptions,
  ): Promise<Uint8Array> {
    this.assertNotDestroyed();
    const { scheme } = this.resolveDerivationTarget(options);
    const keyPair: IKeyPair = this.deriveKeyPair(options);
    return scheme.sign(payload, keyPair);
  }

  public verify(
    identifier: SchemeId | CoinType,
    payload: Uint8Array | string,
    signature: Uint8Array,
    publicKey: Uint8Array,
  ): boolean {
    return this.getScheme(identifier).verify(payload, signature, publicKey);
  }

  public destroy(): void {
    this.#seed.fill(0);
    this._destroyed = true;
  }
}
