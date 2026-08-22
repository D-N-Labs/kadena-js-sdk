import type { ISignedSignatureWithHash } from '@dn-labs/kadena-types/signing';
import {
  CoinType,
  type IAccount,
  type IKeyPair,
  type IPathParams,
  type IScheme,
  type SchemeId,
} from '@dn-labs/kadena-types/wallet';
import {
  base64UrlEncodeArr,
  binToHex,
  hashBin,
} from '@dn-labs/kadena-utils/crypto';
import { mnemonicToSeed, validateMnemonic } from '@scure/bip39';
import { wordlist as englishWordlist } from '@scure/bip39/wordlists/english';
import { KadenaChainweaverScheme, KadenaSlip10Scheme } from './schemes';

export interface HDWalletCreateOptions {
  readonly password?: string;
  readonly schemes?: IScheme[];
}

export interface HDWalletDerivationOptions {
  readonly index?: number;
  readonly scheme?: SchemeId;
  readonly coinType?: CoinType;
  readonly pathParams?: IPathParams;
}

const createDefaultSchemes = (): IScheme[] => [
  new KadenaSlip10Scheme(),
  new KadenaChainweaverScheme(),
];

export class HDWallet {
  readonly #seed: Uint8Array;
  private readonly _schemes: Map<SchemeId, IScheme> = new Map<
    SchemeId,
    IScheme
  >();
  private readonly _coinDefaults: Map<CoinType, SchemeId> = new Map<
    CoinType,
    SchemeId
  >();
  private _destroyed: boolean = false;

  private constructor(seed: Uint8Array, schemes: IScheme[]) {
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
    schemes?: IScheme[],
  ): Promise<HDWallet>;

  public static async fromMnemonic(
    mnemonic: string,
    schemes?: IScheme[],
  ): Promise<HDWallet>;

  public static async fromMnemonic(
    mnemonic: string,
    optionsOrPasswordOrSchemes?: HDWalletCreateOptions | string | IScheme[],
    schemes?: IScheme[],
  ): Promise<HDWallet> {
    if (!validateMnemonic(mnemonic, englishWordlist)) {
      throw new Error('Invalid mnemonic.');
    }

    let password: string | undefined;
    let targetSchemes: IScheme[];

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
      targetSchemes =
        optionsOrPasswordOrSchemes.schemes ?? createDefaultSchemes();
    } else {
      targetSchemes = createDefaultSchemes();
    }

    const seed: Uint8Array = await mnemonicToSeed(mnemonic, password);
    return new HDWallet(seed, targetSchemes);
  }

  public static fromSeed(
    seed: Uint8Array,
    options?: Pick<HDWalletCreateOptions, 'schemes'>,
  ): HDWallet;

  public static fromSeed(seed: Uint8Array, schemes?: IScheme[]): HDWallet;

  public static fromSeed(
    seed: Uint8Array,
    optionsOrSchemes?: Pick<HDWalletCreateOptions, 'schemes'> | IScheme[],
  ): HDWallet {
    let targetSchemes: IScheme[];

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

  public getScheme(identifier: SchemeId | CoinType): IScheme {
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

    const scheme: IScheme | undefined = this._schemes.get(identifier);
    if (!scheme) {
      throw new Error(
        `No Scheme registered for identifier "${identifier}". ` +
          `Registered schemes: ${[...this._schemes.keys()].join(', ')}`,
      );
    }
    return scheme;
  }

  public resolveScheme(identifier: SchemeId | CoinType): IScheme {
    return this.getScheme(identifier);
  }

  public getRegisteredSchemes(): IScheme[] {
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
    let targetScheme: IScheme;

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

    let targetScheme: IScheme;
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

  public sign(
    payload: Uint8Array,
    options: HDWalletDerivationOptions,
  ): Uint8Array;
  public sign(
    payload: Uint8Array,
    index: number,
    identifier?: SchemeId | CoinType,
  ): Uint8Array;
  public sign(
    payload: Uint8Array,
    indexOrOptions: number | HDWalletDerivationOptions,
    identifier: SchemeId | CoinType = CoinType.Kadena,
  ): Uint8Array {
    let keyPair: IKeyPair;
    let targetScheme: IScheme;

    if (typeof indexOrOptions === 'object' && indexOrOptions !== null) {
      const targetIdentifier: SchemeId | CoinType =
        indexOrOptions.scheme ?? indexOrOptions.coinType ?? CoinType.Kadena;
      targetScheme = this.getScheme(targetIdentifier);
      keyPair = this.deriveKeyPair(indexOrOptions);
    } else {
      targetScheme = this.getScheme(identifier);
      keyPair = this.deriveKeyPair(indexOrOptions, identifier);
    }

    return targetScheme.sign(payload, keyPair);
  }

  public signCommand(
    command: string,
    options?: HDWalletDerivationOptions,
  ): ISignedSignatureWithHash;
  public signCommand(
    command: string,
    index: number,
    identifier?: SchemeId | CoinType,
  ): ISignedSignatureWithHash;
  public signCommand(
    command: string,
    indexOrOptions?: number | HDWalletDerivationOptions,
    identifier: SchemeId | CoinType = CoinType.Kadena,
  ): ISignedSignatureWithHash {
    const hshBin: Uint8Array = hashBin(command);
    const hashB64 = base64UrlEncodeArr(hshBin);
    let keyPair: IKeyPair;

    if (typeof indexOrOptions === 'object' && indexOrOptions !== null) {
      keyPair = this.deriveKeyPair(indexOrOptions);
    } else {
      keyPair = this.deriveKeyPair(indexOrOptions ?? 0, identifier);
    }

    const signatureBin =
      typeof indexOrOptions === 'object' && indexOrOptions !== null
        ? this.sign(hshBin, indexOrOptions)
        : this.sign(hshBin, indexOrOptions ?? 0, identifier);

    const sigHex = binToHex(signatureBin);

    return {
      hash: hashB64,
      sig: sigHex,
      pubKey: keyPair.publicKey,
    };
  }

  public verify(
    identifier: SchemeId | CoinType,
    payload: Uint8Array,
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
