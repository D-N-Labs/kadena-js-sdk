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
  ): Promise<HDWallet>;

  public static async fromMnemonic(
    mnemonic: string,
    password?: string,
    schemes?: IHDWalletScheme[],
  ): Promise<HDWallet>;

  public static async fromMnemonic(
    mnemonic: string,
    schemes?: IHDWalletScheme[],
  ): Promise<HDWallet>;

  public static async fromMnemonic(
    mnemonic: string,
    optionsOrPasswordOrSchemes?:
      HDWalletCreateOptions | string | IHDWalletScheme[],
    schemes?: IHDWalletScheme[],
  ): Promise<HDWallet> {
    let password: string | undefined;
    let targetSchemes: IHDWalletScheme[];
    let wordlist: string[] = englishWordlist;

    if (typeof optionsOrPasswordOrSchemes === 'string') {
      password = optionsOrPasswordOrSchemes;
      targetSchemes = schemes ?? createDefaultSchemes();
    } else if (Array.isArray(optionsOrPasswordOrSchemes)) {
      targetSchemes = optionsOrPasswordOrSchemes;
      password = undefined;
    } else if (
      typeof optionsOrPasswordOrSchemes === 'object' &&
      optionsOrPasswordOrSchemes !== null
    ) {
      password = optionsOrPasswordOrSchemes.password;
      wordlist = optionsOrPasswordOrSchemes.wordlist ?? englishWordlist;
      targetSchemes =
        optionsOrPasswordOrSchemes.schemes ?? createDefaultSchemes();
    } else {
      targetSchemes = createDefaultSchemes();
    }

    if (!validateMnemonic(mnemonic, wordlist)) {
      throw new Error('Invalid mnemonic.');
    }

    const seed: Uint8Array = await mnemonicToSeed(mnemonic, password);
    return new HDWallet(seed, targetSchemes);
  }

  public static fromSeed(
    seed: Uint8Array,
    options?: Pick<HDWalletCreateOptions, 'schemes'>,
  ): HDWallet;

  public static fromSeed(
    seed: Uint8Array,
    schemes?: IHDWalletScheme[],
  ): HDWallet;

  public static fromSeed(
    seed: Uint8Array,
    optionsOrSchemes?:
      Pick<HDWalletCreateOptions, 'schemes'> | IHDWalletScheme[],
  ): HDWallet {
    let targetSchemes: IHDWalletScheme[];

    if (Array.isArray(optionsOrSchemes)) {
      targetSchemes = optionsOrSchemes;
    } else if (
      typeof optionsOrSchemes === 'object' &&
      optionsOrSchemes !== null
    ) {
      targetSchemes = optionsOrSchemes.schemes ?? createDefaultSchemes();
    } else {
      targetSchemes = createDefaultSchemes();
    }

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

  public resolveScheme(identifier: SchemeId | CoinType): IHDWalletScheme {
    return this.getScheme(identifier);
  }

  public getRegisteredSchemes(): IHDWalletScheme[] {
    return Array.from(this._schemes.values());
  }

  private assertNotDestroyed(): void {
    if (this._destroyed) throw new Error('HD-Wallet already destroyed.');
  }

  public getAccount(options?: HDWalletDerivationOptions): IAccount;

  public getAccount(index?: number, identifier?: SchemeId | CoinType): IAccount;

  public getAccount(
    indexOrOptions?: number | HDWalletDerivationOptions,
    identifier: SchemeId | CoinType = CoinType.Kadena,
  ): IAccount {
    this.assertNotDestroyed();

    let index: number;
    let targetScheme: IHDWalletScheme;

    if (typeof indexOrOptions === 'object' && indexOrOptions !== null) {
      index = indexOrOptions.index ?? 0;
      const targetIdentifier: SchemeId | CoinType =
        indexOrOptions.scheme ?? indexOrOptions.coinType ?? CoinType.Kadena;
      targetScheme = this.getScheme(targetIdentifier);
    } else {
      index = indexOrOptions ?? 0;
      targetScheme = this.getScheme(identifier);
    }

    return targetScheme.getAccount(this.#seed, index);
  }

  public deriveKeyPair(options: HDWalletDerivationOptions): IKeyPair;

  public deriveKeyPair(
    index: number,
    identifier?: SchemeId | CoinType,
  ): IKeyPair;

  public deriveKeyPair(
    indexOrOptions: number | HDWalletDerivationOptions,
    identifier: SchemeId | CoinType = CoinType.Kadena,
  ): IKeyPair {
    this.assertNotDestroyed();

    let targetScheme: IHDWalletScheme;
    let derivationTarget: string | IPathParams;

    if (typeof indexOrOptions === 'object' && indexOrOptions !== null) {
      const targetIdentifier: SchemeId | CoinType =
        indexOrOptions.scheme ?? indexOrOptions.coinType ?? CoinType.Kadena;
      targetScheme = this.getScheme(targetIdentifier);

      const params: IPathParams = indexOrOptions.pathParams ?? {
        index: indexOrOptions.index ?? 0,
      };
      derivationTarget = targetScheme.buildPath(params);
    } else {
      targetScheme = this.getScheme(identifier);
      derivationTarget = targetScheme.buildPath({ index: indexOrOptions });
    }

    return targetScheme.deriveKeyPair(this.#seed, derivationTarget);
  }

  public async sign(
    payload: Uint8Array | string,
    options?: HDWalletDerivationOptions,
  ): Promise<Uint8Array>;

  public async sign(
    payload: Uint8Array | string,
    index: number,
    identifier?: SchemeId | CoinType,
  ): Promise<Uint8Array>;

  public async sign(
    payload: Uint8Array | string,
    indexOrOptions?: number | HDWalletDerivationOptions,
    identifier: SchemeId | CoinType = CoinType.Kadena,
  ): Promise<Uint8Array> {
    this.assertNotDestroyed();

    let keyPair: IKeyPair;
    let targetScheme: IHDWalletScheme;

    if (typeof indexOrOptions === 'object' && indexOrOptions !== null) {
      const targetIdentifier: SchemeId | CoinType =
        indexOrOptions.scheme ?? indexOrOptions.coinType ?? CoinType.Kadena;
      targetScheme = this.getScheme(targetIdentifier);
      keyPair = this.deriveKeyPair(indexOrOptions);
    } else {
      targetScheme = this.getScheme(identifier);
      keyPair = this.deriveKeyPair(indexOrOptions ?? 0, identifier);
    }

    return targetScheme.sign(payload, keyPair);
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
