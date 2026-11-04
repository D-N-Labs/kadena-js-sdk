import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IEd25519KeyPair } from '@dn-labs/kadena-types/signing';
import {
  base64UrlEncodeArr,
  binToHex,
  hashBin,
  hexToBin,
  restoreKeyPairFromSecretKey,
  sign,
  signHash,
} from '@dn-labs/kadena-utils/crypto';
import {
  ApduResponse,
  CommandUtils,
  type DeviceId,
  DeviceModelId,
  type DisconnectHandler,
  type DmkError,
  GeneralDmkError,
  type Transport,
  type TransportArgs,
  TransportConnectedDevice,
  type TransportDeviceModel,
  type TransportDiscoveredDevice,
  type TransportFactory,
  type TransportIdentifier,
} from '@ledgerhq/device-management-kit';
import { type Observable, of } from 'rxjs';
import {
  CLA_KADENA,
  INS_GET_PUBLIC_KEY,
  INS_GET_VERSION,
  INS_PROMPT_PUBLIC_KEY,
  INS_SIGN_HASH,
  INS_SIGN_TRANSFER_CREATE_TX,
  INS_SIGN_TRANSFER_CROSSCHAIN_TX,
  INS_SIGN_TRANSFER_TX,
  INS_SIGN_TX,
  P1_FIRST_CHUNK,
  P1_LAST_CHUNK,
  SW_CLA_NOT_SUPPORTED,
  SW_DATA_INVALID,
  SW_INS_NOT_SUPPORTED,
  SW_OK,
  SW_WRONG_LENGTH,
  SW_WRONG_P1P2,
} from '../../constants';
import { concatBuffers } from '../../utils';

export const IN_MEMORY_TRANSPORT_IDENTIFIER: TransportIdentifier =
  'IN_MEMORY_APDU_TRANSPORT';

const CLA_BOLOS: number = 0xb0;
const INS_BOLOS_GET_APP_AND_VERSION: number = 0x01;
const CLA_KADENA_ALT: number = 0x80;

export interface RecordedApduFrame {
  readonly cla: number;
  readonly ins: number;
  readonly p1: number;
  readonly p2: number;
  readonly data: Uint8Array;
  readonly rawApdu: Uint8Array;
  readonly chunkIndex: number;
}

export type ApduHookResult =
  number | ApduResponse | void | Promise<number | ApduResponse | void>;

export interface InstructionErrorRule {
  readonly ins: number;
  readonly statusWord: number;
  readonly chunkIndex?: number;
  readonly once?: boolean;
}

export interface InMemoryTransportOptions {
  readonly seed?: string;
  readonly appName?: string;
  readonly appVersion?: string;
  readonly deviceId?: DeviceId;
  readonly deviceModelId?: DeviceModelId;
  readonly statusWords?: Partial<Record<number, number | readonly number[]>>;
  readonly chunkStatusWords?: Partial<
    Record<number, Readonly<Record<number, number>>>
  >;
  readonly onApdu?: (frame: RecordedApduFrame) => ApduHookResult;
}

export interface InMemoryTransportController {
  readonly transportFactory: TransportFactory;
  readonly sentApdus: readonly RecordedApduFrame[];
  getKeyPair(pathOrIndex?: string | number): IEd25519KeyPair;
  getPublicKey(pathOrIndex?: string | number): HexString;
  setInstructionError(
    ins: number,
    statusWord: number,
    options?: { readonly chunkIndex?: number; readonly once?: boolean },
  ): void;
  setChunkError(ins: number, chunkIndex: number, statusWord: number): void;
  setNextError(statusWord: number): void;
  setNextTransportError(error: Error | DmkError): void;
  setApduHook(
    hook: ((frame: RecordedApduFrame) => ApduHookResult) | undefined,
  ): void;
  clearErrors(): void;
  clearSentApdus(): void;
  reset(): void;
  handleRawApdu(rawApdu: Uint8Array): Promise<ApduResponse>;
}

export type InMemoryTransportAdapter = TransportFactory &
  InMemoryTransportController;

interface ActiveChunkStream {
  readonly ins: number;
  readonly txType?: number;
  readonly chunks: Uint8Array[];
  chunkIndex: number;
}

interface ParsedBip32Path {
  readonly path: string;
  readonly byteLength: number;
}

interface ParsedTransferPayload {
  readonly path: string;
  readonly txType: number;
  readonly recipient: string;
  readonly targetChain: string;
  readonly network: string;
  readonly amount: string;
  readonly namespace: string;
  readonly module: string;
  readonly gasPrice: string;
  readonly gasLimit: string;
  readonly creationTime: string;
  readonly chainId: string;
  readonly nonce: string;
  readonly ttl: string;
}

export function makeApduResponse(
  data: Uint8Array,
  statusWord: number = SW_OK,
): ApduResponse {
  const statusCode: Uint8Array = new Uint8Array([
    (statusWord >> 8) & 0xff,
    statusWord & 0xff,
  ]);
  return new ApduResponse({ data, statusCode });
}

function parseBip32PathBuffer(
  data: Uint8Array,
  offset: number = 0,
): ParsedBip32Path | undefined {
  if (offset >= data.length) {
    return undefined;
  }

  const segmentCount: number = data[offset]!;
  if (segmentCount < 1 || segmentCount > 10) {
    return undefined;
  }

  const byteLength: number = 1 + segmentCount * 4;
  if (offset + byteLength > data.length) {
    return undefined;
  }

  const view: DataView = new DataView(
    data.buffer,
    data.byteOffset + offset + 1,
    segmentCount * 4,
  );
  const segments: string[] = [];

  for (let i = 0; i < segmentCount; i++) {
    const raw: number = view.getUint32(i * 4, true);
    const isHardened: boolean = (raw & 0x80000000) !== 0;
    const index: number = raw & 0x7fffffff;
    segments.push(isHardened ? `${index}'` : `${index}`);
  }

  return {
    path: `m/${segments.join('/')}`,
    byteLength,
  };
}

function normalizeCanonicalPath(pathOrIndex: string | number = 0): string {
  if (typeof pathOrIndex === 'number') {
    return `m/44'/626'/${pathOrIndex}'`;
  }

  const trimmed: string = pathOrIndex.trim();
  const withoutPrefix: string = trimmed.startsWith('m/')
    ? trimmed.slice(2)
    : trimmed;
  const normalizedSegments: string[] = withoutPrefix
    .split('/')
    .map((seg: string): string => {
      if (seg.endsWith('h') || seg.endsWith('H')) {
        return `${seg.slice(0, -1)}'`;
      }
      return seg;
    });

  return `m/${normalizedSegments.join('/')}`;
}

function isCompleteTxPayload(data: Uint8Array): boolean {
  if (data.length < 9) {
    return false;
  }

  const view: DataView = new DataView(
    data.buffer,
    data.byteOffset,
    data.byteLength,
  );
  const txLength: number = view.getUint32(0, true);
  if (4 + txLength >= data.length) {
    return false;
  }

  const pathInfo: ParsedBip32Path | undefined = parseBip32PathBuffer(
    data,
    4 + txLength,
  );
  if (!pathInfo) {
    return false;
  }

  return 4 + txLength + pathInfo.byteLength === data.length;
}

function readTwelveTextFields(
  payload: Uint8Array,
  startOffset: number,
): string[] | undefined {
  let offset: number = startOffset;
  const fields: string[] = [];
  const decoder: TextDecoder = new TextDecoder();

  for (let i = 0; i < 12; i++) {
    if (offset >= payload.length) {
      return undefined;
    }
    const byteLength: number = payload[offset]!;
    offset += 1;
    if (offset + byteLength > payload.length) {
      return undefined;
    }
    fields.push(decoder.decode(payload.subarray(offset, offset + byteLength)));
    offset += byteLength;
  }

  if (offset !== payload.length) {
    return undefined;
  }

  return fields;
}

function peekTransferTxType(data: Uint8Array, ins: number): number | undefined {
  if (ins === INS_SIGN_TRANSFER_CREATE_TX) {
    return 1;
  }
  if (ins === INS_SIGN_TRANSFER_CROSSCHAIN_TX) {
    return 2;
  }
  if (ins !== INS_SIGN_TRANSFER_TX) {
    return undefined;
  }

  const pathInfo: ParsedBip32Path | undefined = parseBip32PathBuffer(data, 0);
  if (!pathInfo || pathInfo.byteLength >= data.length) {
    return undefined;
  }

  const txTypeByte: number = data[pathInfo.byteLength]!;
  if (txTypeByte === 0 || txTypeByte === 1 || txTypeByte === 2) {
    return txTypeByte;
  }

  return undefined;
}

function parseCompleteTransferPayload(
  payload: Uint8Array,
  ins: number,
): ParsedTransferPayload | undefined {
  const pathInfo: ParsedBip32Path | undefined = parseBip32PathBuffer(
    payload,
    0,
  );
  if (!pathInfo || pathInfo.byteLength >= payload.length) {
    return undefined;
  }

  let txType: number | undefined;
  let fields: string[] | undefined;

  const candidateTxType: number = payload[pathInfo.byteLength]!;
  if (candidateTxType === 0 || candidateTxType === 1 || candidateTxType === 2) {
    const withTxTypeFields: string[] | undefined = readTwelveTextFields(
      payload,
      pathInfo.byteLength + 1,
    );
    if (withTxTypeFields) {
      fields = withTxTypeFields;
      txType =
        ins === INS_SIGN_TRANSFER_CREATE_TX
          ? 1
          : ins === INS_SIGN_TRANSFER_CROSSCHAIN_TX
            ? 2
            : candidateTxType;
    }
  }

  if (!fields) {
    const withoutTxTypeFields: string[] | undefined = readTwelveTextFields(
      payload,
      pathInfo.byteLength,
    );
    if (withoutTxTypeFields) {
      fields = withoutTxTypeFields;
      txType =
        ins === INS_SIGN_TRANSFER_CREATE_TX
          ? 1
          : ins === INS_SIGN_TRANSFER_CROSSCHAIN_TX
            ? 2
            : 0;
    }
  }

  if (!fields || txType === undefined) {
    return undefined;
  }

  const parsed: ParsedTransferPayload = {
    path: pathInfo.path,
    txType,
    recipient: fields[0]!,
    targetChain: fields[1]!,
    network: fields[2]!,
    amount: fields[3]!,
    namespace: fields[4]!,
    module: fields[5]!,
    gasPrice: fields[6]!,
    gasLimit: fields[7]!,
    creationTime: fields[8]!,
    chainId: fields[9]!,
    nonce: fields[10]!,
    ttl: fields[11]!,
  };

  if (
    parsed.txType === 2 &&
    (parsed.targetChain === '' || parsed.targetChain === parsed.chainId)
  ) {
    return undefined;
  }

  return parsed;
}

function buildDeviceTransferPactCmd(
  parsed: ParsedTransferPayload,
  pubkey: HexString,
): string {
  const {
    txType,
    recipient,
    targetChain,
    network,
    amount,
    namespace: namespace_,
    module: module_,
    gasPrice,
    gasLimit,
    creationTime,
    chainId,
    nonce,
    ttl,
  } = parsed;

  let cmd: string = `{"networkId":"${network}"`;
  if (txType === 0) {
    cmd += ',"payload":{"exec":{"data":{},"code":"';
    cmd +=
      namespace_ === ''
        ? '(coin.transfer'
        : `(${namespace_}.${module_}.transfer`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" ${amount})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amount}],"name":"${namespace_ === '' ? 'coin' : `${namespace_}.${module_}`}.TRANSFER"},{"args":[],"name":"coin.GAS"}]}]`;
  } else if (txType === 1) {
    cmd += `,"payload":{"exec":{"data":{"ks":{"pred":"keys-all","keys":["${recipient}"]}},"code":"`;
    cmd +=
      namespace_ === ''
        ? '(coin.transfer-create'
        : `(${namespace_}.${module_}.transfer-create`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" (read-keyset \\"ks\\") ${amount})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amount}],"name":"${namespace_ === '' ? 'coin' : `${namespace_}.${module_}`}.TRANSFER"},{"args":[],"name":"coin.GAS"}]}]`;
  } else {
    cmd += `,"payload":{"exec":{"data":{"ks":{"pred":"keys-all","keys":["${recipient}"]}},"code":"`;
    cmd +=
      namespace_ === ''
        ? '(coin.transfer-crosschain'
        : `(${namespace_}.${module_}.transfer-crosschain`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" (read-keyset \\"ks\\") \\"${targetChain}\\" ${amount})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amount},"${targetChain}"],"name":"${namespace_ === '' ? 'coin' : `${namespace_}.${module_}`}.TRANSFER_XCHAIN"},{"args":[],"name":"coin.GAS"}]}]`;
  }

  cmd += `,"meta":{"creationTime":${creationTime},"ttl":${ttl},"gasLimit":${gasLimit},"chainId":"${chainId}","gasPrice":${gasPrice},"sender":"k:${pubkey}"},"nonce":"${nonce}"}`;
  return cmd;
}

function isTransferInstruction(ins: number): boolean {
  return (
    ins === INS_SIGN_TRANSFER_TX ||
    ins === INS_SIGN_TRANSFER_CREATE_TX ||
    ins === INS_SIGN_TRANSFER_CROSSCHAIN_TX
  );
}

type ConnectReturnType = Awaited<ReturnType<Transport['connect']>>;
type DisconnectReturnType = Awaited<ReturnType<Transport['disconnect']>>;
type SendApduReturnType = Awaited<
  ReturnType<TransportConnectedDevice['sendApdu']>
>;

export class InMemoryApduTransport
  implements Transport, InMemoryTransportController
{
  readonly #seed: string;
  readonly #appName: string;
  readonly #appVersion: string;
  readonly #deviceId: DeviceId;
  readonly #deviceModelId: DeviceModelId;
  readonly #sentApdus: RecordedApduFrame[] = [];
  readonly #errorRules: InstructionErrorRule[] = [];
  readonly #initialOptions: InMemoryTransportOptions;
  #nextErrorStatusWord: number | undefined;
  #nextTransportError: DmkError | undefined;
  #apduHook: ((frame: RecordedApduFrame) => ApduHookResult) | undefined;
  #activeStream: ActiveChunkStream | undefined;
  #transportArgs: TransportArgs | undefined;

  public readonly transportFactory: TransportFactory;

  constructor(options: InMemoryTransportOptions = {}) {
    this.#initialOptions = options;
    this.#seed = options.seed ?? 'kadena-ledger-in-memory-seed';
    this.#appName = options.appName ?? 'Kadena';
    this.#appVersion = options.appVersion ?? '2.0.0';
    this.#deviceId = options.deviceId ?? 'in-memory-ledger-device';
    this.#deviceModelId = options.deviceModelId ?? DeviceModelId.NANO_SP;
    this.#apduHook = options.onApdu;
    this.#applyConfiguredErrors(options);

    this.transportFactory = (args: TransportArgs): Transport => {
      this.#transportArgs = args;
      return this;
    };
  }

  public get sentApdus(): readonly RecordedApduFrame[] {
    return this.#sentApdus;
  }

  public getIdentifier(): TransportIdentifier {
    return IN_MEMORY_TRANSPORT_IDENTIFIER;
  }

  public isSupported(): boolean {
    return true;
  }

  public listenToAvailableDevices(): Observable<TransportDiscoveredDevice[]> {
    return of([this.#buildDiscoveredDevice()]);
  }

  public startDiscovering(): Observable<TransportDiscoveredDevice> {
    return of(this.#buildDiscoveredDevice());
  }

  public stopDiscovering(): void {
    // No-op for in-memory discovery
  }

  public async connect(params: {
    deviceId: DeviceId;
    onDisconnect: DisconnectHandler;
  }): Promise<ConnectReturnType> {
    const discovered: TransportDiscoveredDevice = this.#buildDiscoveredDevice();
    const connectedDevice: TransportConnectedDevice =
      new TransportConnectedDevice({
        id: params.deviceId || discovered.id,
        deviceModel: discovered.deviceModel,
        type: 'USB',
        transport: IN_MEMORY_TRANSPORT_IDENTIFIER,
        sendApdu: async (apdu: Uint8Array): Promise<SendApduReturnType> => {
          if (this.#nextTransportError) {
            const err: DmkError = this.#nextTransportError;
            this.#nextTransportError = undefined;
            this.#activeStream = undefined;
            return this.#makeLeft(err);
          }

          try {
            const response: ApduResponse = await this.handleRawApdu(apdu);
            return this.#makeRight(response);
          } catch (err: unknown) {
            this.#activeStream = undefined;
            return this.#makeLeft(new GeneralDmkError(err));
          }
        },
      });

    return this.#makeRight(connectedDevice) as ConnectReturnType;
  }

  public async disconnect(_params: {
    connectedDevice: TransportConnectedDevice;
  }): Promise<DisconnectReturnType> {
    this.#activeStream = undefined;
    return this.#makeRight(undefined);
  }

  public getKeyPair(pathOrIndex: string | number = 0): IEd25519KeyPair {
    const canonicalPath: string = normalizeCanonicalPath(pathOrIndex);
    const seedHex: HexString = binToHex(
      hashBin(`${this.#seed}:${canonicalPath}`),
    );
    return restoreKeyPairFromSecretKey(seedHex);
  }

  public getPublicKey(pathOrIndex: string | number = 0): HexString {
    return this.getKeyPair(pathOrIndex).publicKey;
  }

  public setInstructionError(
    ins: number,
    statusWord: number,
    options?: { readonly chunkIndex?: number; readonly once?: boolean },
  ): void {
    this.#errorRules.push({
      ins,
      statusWord,
      chunkIndex: options?.chunkIndex,
      once: options?.once,
    });
  }

  public setChunkError(
    ins: number,
    chunkIndex: number,
    statusWord: number,
  ): void {
    this.setInstructionError(ins, statusWord, { chunkIndex });
  }

  public setNextError(statusWord: number): void {
    this.#nextErrorStatusWord = statusWord;
  }

  public setNextTransportError(error: Error | DmkError): void {
    this.#nextTransportError =
      '_tag' in error ? error : new GeneralDmkError(error);
  }

  public setApduHook(
    hook: ((frame: RecordedApduFrame) => ApduHookResult) | undefined,
  ): void {
    this.#apduHook = hook;
  }

  public clearErrors(): void {
    this.#errorRules.length = 0;
    this.#nextErrorStatusWord = undefined;
    this.#nextTransportError = undefined;
  }

  public clearSentApdus(): void {
    this.#sentApdus.length = 0;
  }

  public reset(): void {
    this.clearErrors();
    this.clearSentApdus();
    this.#activeStream = undefined;
    this.#apduHook = this.#initialOptions.onApdu;
    this.#applyConfiguredErrors(this.#initialOptions);
  }

  public async handleRawApdu(rawApdu: Uint8Array): Promise<ApduResponse> {
    if (rawApdu.length < 4) {
      this.#activeStream = undefined;
      return makeApduResponse(new Uint8Array(0), SW_WRONG_LENGTH);
    }

    const cla: number = rawApdu[0]!;
    const ins: number = rawApdu[1]!;
    const p1: number = rawApdu[2]!;
    const p2: number = rawApdu[3]!;
    const lc: number = rawApdu.length >= 5 ? rawApdu[4]! : 0;

    if (rawApdu.length < 5 + lc) {
      this.#activeStream = undefined;
      return makeApduResponse(new Uint8Array(0), SW_WRONG_LENGTH);
    }

    const data: Uint8Array = rawApdu.subarray(5, 5 + lc);
    const isBolosVersion: boolean =
      cla === CLA_BOLOS && ins === INS_BOLOS_GET_APP_AND_VERSION;

    const isContinuingStream: boolean =
      this.#activeStream !== undefined && this.#activeStream.ins === ins;
    const chunkIndex: number = isContinuingStream
      ? this.#activeStream!.chunkIndex
      : 0;

    const txType: number | undefined = isContinuingStream
      ? this.#activeStream!.txType
      : peekTransferTxType(data, ins);

    const frame: RecordedApduFrame = {
      cla,
      ins,
      p1,
      p2,
      data: new Uint8Array(data),
      rawApdu: new Uint8Array(rawApdu),
      chunkIndex,
    };
    this.#sentApdus.push(frame);

    if (this.#apduHook) {
      const hookResult: number | ApduResponse | void =
        await this.#apduHook(frame);
      if (hookResult instanceof ApduResponse) {
        if (!CommandUtils.isSuccessResponse(hookResult)) {
          this.#activeStream = undefined;
        }
        return hookResult;
      }
      if (typeof hookResult === 'number' && hookResult !== SW_OK) {
        this.#activeStream = undefined;
        return makeApduResponse(new Uint8Array(0), hookResult);
      }
    }

    if (this.#nextErrorStatusWord !== undefined) {
      const statusWord: number = this.#nextErrorStatusWord;
      this.#nextErrorStatusWord = undefined;
      if (statusWord !== SW_OK) {
        this.#activeStream = undefined;
        return makeApduResponse(new Uint8Array(0), statusWord);
      }
    }

    const matchedRuleStatusWord: number | undefined = this.#matchErrorRule(
      ins,
      isBolosVersion,
      txType,
      chunkIndex,
    );
    if (
      matchedRuleStatusWord !== undefined &&
      matchedRuleStatusWord !== SW_OK
    ) {
      this.#activeStream = undefined;
      return makeApduResponse(new Uint8Array(0), matchedRuleStatusWord);
    }

    if (cla !== CLA_KADENA && cla !== CLA_KADENA_ALT && !isBolosVersion) {
      this.#activeStream = undefined;
      return makeApduResponse(new Uint8Array(0), SW_CLA_NOT_SUPPORTED);
    }

    if (isBolosVersion || ins === INS_GET_VERSION) {
      this.#activeStream = undefined;
      return this.#handleGetVersion();
    }

    if (ins === INS_GET_PUBLIC_KEY || ins === INS_PROMPT_PUBLIC_KEY) {
      this.#activeStream = undefined;
      return this.#handleGetPublicKey(p1, p2, data);
    }

    if (ins === INS_SIGN_HASH) {
      this.#activeStream = undefined;
      return this.#handleSignHash(p1, p2, data);
    }

    if (ins === INS_SIGN_TX) {
      return this.#handleSignTx(ins, p1, p2, data, chunkIndex);
    }

    if (isTransferInstruction(ins)) {
      return this.#handleSignTransfer(ins, txType, p1, p2, data, chunkIndex);
    }

    this.#activeStream = undefined;
    return makeApduResponse(new Uint8Array(0), SW_INS_NOT_SUPPORTED);
  }

  #handleGetVersion(): ApduResponse {
    const encoder: TextEncoder = new TextEncoder();
    const nameBytes: Uint8Array = encoder.encode(this.#appName);
    const versionBytes: Uint8Array = encoder.encode(this.#appVersion);
    const responseData: Uint8Array = new Uint8Array(
      1 + 1 + nameBytes.length + 1 + versionBytes.length,
    );
    responseData[0] = 0x01;
    responseData[1] = nameBytes.length;
    responseData.set(nameBytes, 2);
    responseData[2 + nameBytes.length] = versionBytes.length;
    responseData.set(versionBytes, 3 + nameBytes.length);

    return makeApduResponse(responseData, SW_OK);
  }

  #handleGetPublicKey(p1: number, p2: number, data: Uint8Array): ApduResponse {
    if (p1 !== 0x00 || p2 !== 0x00) {
      return makeApduResponse(new Uint8Array(0), SW_WRONG_P1P2);
    }

    const pathInfo: ParsedBip32Path | undefined = parseBip32PathBuffer(data, 0);
    if (!pathInfo || pathInfo.byteLength !== data.length) {
      return makeApduResponse(new Uint8Array(0), SW_DATA_INVALID);
    }

    const keyPair: IEd25519KeyPair = this.getKeyPair(pathInfo.path);
    const pubKeyBytes: Uint8Array = hexToBin(keyPair.publicKey);
    const addressBytes: Uint8Array = new TextEncoder().encode(
      `k:${keyPair.publicKey}`,
    );

    const responseData: Uint8Array = new Uint8Array(
      1 + pubKeyBytes.length + 1 + addressBytes.length,
    );
    responseData[0] = pubKeyBytes.length;
    responseData.set(pubKeyBytes, 1);
    responseData[1 + pubKeyBytes.length] = addressBytes.length;
    responseData.set(addressBytes, 2 + pubKeyBytes.length);

    return makeApduResponse(responseData, SW_OK);
  }

  #handleSignHash(p1: number, p2: number, data: Uint8Array): ApduResponse {
    if (p1 !== 0x00 || p2 !== 0x00) {
      return makeApduResponse(new Uint8Array(0), SW_WRONG_P1P2);
    }

    if (data.length < 32 + 5) {
      return makeApduResponse(new Uint8Array(0), SW_WRONG_LENGTH);
    }

    const hashBytes: Uint8Array = data.subarray(0, 32);
    const pathInfo: ParsedBip32Path | undefined = parseBip32PathBuffer(
      data,
      32,
    );
    if (!pathInfo || 32 + pathInfo.byteLength !== data.length) {
      return makeApduResponse(new Uint8Array(0), SW_DATA_INVALID);
    }

    const keyPair: IEd25519KeyPair = this.getKeyPair(pathInfo.path);
    const signed = signHash(base64UrlEncodeArr(hashBytes), keyPair);
    if (!signed.sig) {
      return makeApduResponse(new Uint8Array(0), SW_DATA_INVALID);
    }

    return makeApduResponse(hexToBin(signed.sig), SW_OK);
  }

  #handleSignTx(
    ins: number,
    p1: number,
    p2: number,
    data: Uint8Array,
    chunkIndex: number,
  ): ApduResponse {
    if ((p1 !== P1_FIRST_CHUNK && p1 !== P1_LAST_CHUNK) || p2 !== 0x00) {
      this.#activeStream = undefined;
      return makeApduResponse(new Uint8Array(0), SW_WRONG_P1P2);
    }

    if (!this.#activeStream || this.#activeStream.ins !== ins) {
      this.#activeStream = {
        ins,
        chunks: [],
        chunkIndex: 0,
      };
    }

    this.#activeStream.chunks.push(new Uint8Array(data));
    this.#activeStream.chunkIndex = chunkIndex + 1;

    const shouldFinalize: boolean =
      p1 === P1_LAST_CHUNK || (chunkIndex === 0 && isCompleteTxPayload(data));

    if (!shouldFinalize) {
      return makeApduResponse(new Uint8Array(0), SW_OK);
    }

    const fullPayload: Uint8Array = concatBuffers(this.#activeStream.chunks);
    this.#activeStream = undefined;

    if (fullPayload.length < 9) {
      return makeApduResponse(new Uint8Array(0), SW_DATA_INVALID);
    }

    const view: DataView = new DataView(
      fullPayload.buffer,
      fullPayload.byteOffset,
      fullPayload.byteLength,
    );
    const txLength: number = view.getUint32(0, true);
    if (4 + txLength >= fullPayload.length) {
      return makeApduResponse(new Uint8Array(0), SW_DATA_INVALID);
    }

    const txBytes: Uint8Array = fullPayload.subarray(4, 4 + txLength);
    const pathInfo: ParsedBip32Path | undefined = parseBip32PathBuffer(
      fullPayload,
      4 + txLength,
    );
    if (
      !pathInfo ||
      4 + txLength + pathInfo.byteLength !== fullPayload.length
    ) {
      return makeApduResponse(new Uint8Array(0), SW_DATA_INVALID);
    }

    const keyPair: IEd25519KeyPair = this.getKeyPair(pathInfo.path);
    const digest: Uint8Array = hashBin(txBytes);
    const signed = signHash(base64UrlEncodeArr(digest), keyPair);
    if (!signed.sig) {
      return makeApduResponse(new Uint8Array(0), SW_DATA_INVALID);
    }

    return makeApduResponse(hexToBin(signed.sig), SW_OK);
  }

  #handleSignTransfer(
    ins: number,
    txType: number | undefined,
    p1: number,
    p2: number,
    data: Uint8Array,
    chunkIndex: number,
  ): ApduResponse {
    if ((p1 !== P1_FIRST_CHUNK && p1 !== P1_LAST_CHUNK) || p2 !== 0x00) {
      this.#activeStream = undefined;
      return makeApduResponse(new Uint8Array(0), SW_WRONG_P1P2);
    }

    if (!this.#activeStream || this.#activeStream.ins !== ins) {
      this.#activeStream = {
        ins,
        txType,
        chunks: [],
        chunkIndex: 0,
      };
    }

    this.#activeStream.chunks.push(new Uint8Array(data));
    this.#activeStream.chunkIndex = chunkIndex + 1;

    const shouldFinalize: boolean =
      p1 === P1_LAST_CHUNK ||
      (chunkIndex === 0 &&
        parseCompleteTransferPayload(data, ins) !== undefined);

    if (!shouldFinalize) {
      return makeApduResponse(new Uint8Array(0), SW_OK);
    }

    const fullPayload: Uint8Array = concatBuffers(this.#activeStream.chunks);
    this.#activeStream = undefined;

    const parsed: ParsedTransferPayload | undefined =
      parseCompleteTransferPayload(fullPayload, ins);
    if (!parsed) {
      return makeApduResponse(new Uint8Array(0), SW_DATA_INVALID);
    }

    const keyPair: IEd25519KeyPair = this.getKeyPair(parsed.path);
    const cmd: string = buildDeviceTransferPactCmd(parsed, keyPair.publicKey);
    const signed = sign(cmd, keyPair);
    if (!signed.sig) {
      return makeApduResponse(new Uint8Array(0), SW_DATA_INVALID);
    }

    const sigBytes: Uint8Array = hexToBin(signed.sig);
    const pubKeyBytes: Uint8Array = hexToBin(keyPair.publicKey);
    const responseData: Uint8Array = new Uint8Array(
      sigBytes.length + pubKeyBytes.length,
    );
    responseData.set(sigBytes, 0);
    responseData.set(pubKeyBytes, sigBytes.length);

    return makeApduResponse(responseData, SW_OK);
  }

  #applyConfiguredErrors(options: InMemoryTransportOptions): void {
    if (options.statusWords) {
      for (const [insKey, value] of Object.entries(options.statusWords)) {
        const ins: number = Number(insKey);
        if (typeof value === 'number') {
          this.setInstructionError(ins, value);
        } else if (Array.isArray(value)) {
          value.forEach((sw: number, idx: number): void => {
            this.setChunkError(ins, idx, sw);
          });
        }
      }
    }

    if (options.chunkStatusWords) {
      for (const [insKey, chunkMap] of Object.entries(
        options.chunkStatusWords,
      )) {
        if (!chunkMap) {
          continue;
        }
        const ins: number = Number(insKey);
        for (const [chunkKey, sw] of Object.entries(chunkMap)) {
          this.setChunkError(ins, Number(chunkKey), sw);
        }
      }
    }
  }

  #matchErrorRule(
    ins: number,
    isBolosVersion: boolean,
    txType: number | undefined,
    chunkIndex: number,
  ): number | undefined {
    const candidateInstructions: number[] = [ins];
    if (isBolosVersion) {
      candidateInstructions.push(INS_GET_VERSION);
    }
    if (ins === INS_SIGN_TRANSFER_TX) {
      if (txType === 1) {
        candidateInstructions.push(INS_SIGN_TRANSFER_CREATE_TX);
      } else if (txType === 2) {
        candidateInstructions.push(INS_SIGN_TRANSFER_CROSSCHAIN_TX);
      }
    }

    const ruleIndex: number = this.#errorRules.findIndex(
      (rule: InstructionErrorRule): boolean =>
        candidateInstructions.includes(rule.ins) &&
        (rule.chunkIndex === undefined || rule.chunkIndex === chunkIndex),
    );

    if (ruleIndex === -1) {
      return undefined;
    }

    const matched: InstructionErrorRule = this.#errorRules[ruleIndex]!;
    if (matched.once) {
      this.#errorRules.splice(ruleIndex, 1);
    }

    return matched.statusWord;
  }

  #buildDiscoveredDevice(): TransportDiscoveredDevice {
    const fallbackDeviceModel: TransportDeviceModel = {
      id: this.#deviceModelId,
      productName: 'Ledger Nano S Plus (In-Memory)',
      usbProductId: 0x50,
      bootloaderUsbProductId: 0x0001,
      getBlockSize: (): number => 32,
      usbOnly: true,
      memorySize: 320 * 1024,
      masks: [0x33100000],
    };

    const deviceModel: TransportDeviceModel = this.#transportArgs
      ? this.#transportArgs.deviceModelDataSource.getDeviceModel({
          id: this.#deviceModelId,
        })
      : fallbackDeviceModel;

    return {
      id: this.#deviceId,
      deviceModel,
      transport: IN_MEMORY_TRANSPORT_IDENTIFIER,
      name: deviceModel.productName,
    };
  }

  #makeRight<R>(
    value: R,
  ): SendApduReturnType & ConnectReturnType & DisconnectReturnType {
    if (!this.#transportArgs) {
      throw new Error('InMemoryApduTransport has not been initialized by DMK.');
    }
    const seedEither = this.#transportArgs
      .apduReceiverServiceFactory()
      .handleFrame(new Uint8Array(0));
    return seedEither
      .swap()
      .map((): R => value) as unknown as SendApduReturnType &
      ConnectReturnType &
      DisconnectReturnType;
  }

  #makeLeft<L>(error: L): SendApduReturnType {
    if (!this.#transportArgs) {
      throw new Error('InMemoryApduTransport has not been initialized by DMK.');
    }
    const seedEither = this.#transportArgs
      .apduReceiverServiceFactory()
      .handleFrame(new Uint8Array(0));
    return seedEither.mapLeft((): L => error) as unknown as SendApduReturnType;
  }
}

export function createInMemoryTransport(
  options: InMemoryTransportOptions = {},
): InMemoryTransportAdapter {
  const instance: InMemoryApduTransport = new InMemoryApduTransport(options);

  const factoryFn = ((args: TransportArgs): Transport =>
    instance.transportFactory(args)) as InMemoryTransportAdapter;

  Object.defineProperties(factoryFn, {
    transportFactory: {
      get: (): TransportFactory => factoryFn,
      enumerable: true,
    },
    sentApdus: {
      get: (): readonly RecordedApduFrame[] => instance.sentApdus,
      enumerable: true,
    },
    getKeyPair: {
      value: instance.getKeyPair.bind(instance),
      enumerable: true,
    },
    getPublicKey: {
      value: instance.getPublicKey.bind(instance),
      enumerable: true,
    },
    setInstructionError: {
      value: instance.setInstructionError.bind(instance),
      enumerable: true,
    },
    setChunkError: {
      value: instance.setChunkError.bind(instance),
      enumerable: true,
    },
    setNextError: {
      value: instance.setNextError.bind(instance),
      enumerable: true,
    },
    setNextTransportError: {
      value: instance.setNextTransportError.bind(instance),
      enumerable: true,
    },
    setApduHook: {
      value: instance.setApduHook.bind(instance),
      enumerable: true,
    },
    clearErrors: {
      value: instance.clearErrors.bind(instance),
      enumerable: true,
    },
    clearSentApdus: {
      value: instance.clearSentApdus.bind(instance),
      enumerable: true,
    },
    reset: {
      value: instance.reset.bind(instance),
      enumerable: true,
    },
    handleRawApdu: {
      value: instance.handleRawApdu.bind(instance),
      enumerable: true,
    },
  });

  return factoryFn;
}

export function inMemoryTransportFactory(
  options: InMemoryTransportOptions = {},
): TransportFactory {
  return createInMemoryTransport(options);
}
