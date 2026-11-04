import type { HexString } from '@dn-labs/kadena-types/encoding';
import { binToHex, hash } from '@dn-labs/kadena-utils/crypto';
import {
  type Apdu,
  ApduBuilder,
  type ApduResponse,
  type CommandResult,
  CommandResultFactory,
  InvalidStatusWordError,
} from '@ledgerhq/device-management-kit';
import { CLA_KADENA, INS_SIGN_TRANSFER_TX } from '../constants';
import type { KadenaCommandErrorCode } from '../errors';
import { resolveKadenaDerivationPath, serializeBip32Path } from '../path';
import {
  type BuildTransactionResult,
  TransactionType,
  type TransferTxParams,
} from '../types';
import { concatBuffers, textPayload } from '../utils';
import { BaseKadenaCommand } from './BaseKadena.command';

export interface NormalizedTransferParams {
  readonly kind: 'NormalizedTransferParams';
  readonly index: number;
  readonly path: string;
  readonly namespace: string;
  readonly module: string;
  readonly recipient: string;
  readonly amount: string;
  readonly targetChain: number;
  readonly chainId: number;
  readonly network: string;
  readonly gasPrice: string;
  readonly gasLimit: string;
  readonly creationTime: number;
  readonly ttl: string;
  readonly nonce: string;
  readonly txType: TransactionType;
}

export function isNormalizedTransferParams(
  params: TransferTxParams | NormalizedTransferParams,
): params is NormalizedTransferParams {
  return 'kind' in params && params.kind === 'NormalizedTransferParams';
}

function formatDecimalAmount(amount: string | number): string {
  if (typeof amount === 'number') {
    return Number.isInteger(amount) ? `${amount}.0` : amount.toString();
  }
  return amount.includes('.') ? amount : `${amount}.0`;
}

export function normalizeTransferParams(
  params: TransferTxParams | NormalizedTransferParams,
  txType: TransactionType = TransactionType.TRANSFER,
): NormalizedTransferParams {
  if (isNormalizedTransferParams(params)) {
    return params.txType === txType ? params : { ...params, txType };
  }

  const { index, path } = resolveKadenaDerivationPath({
    index: params.index,
    path: params.path,
  });
  const recipient: string = params.recipient.startsWith('k:')
    ? params.recipient.substring(2)
    : params.recipient;
  const namespace: string = params.namespace ?? '';
  const module: string = params.module ?? '';
  const amount: string = formatDecimalAmount(params.amount);
  const gasPrice: string = (params.gasPrice ?? '1.0e-6').toString();
  const gasLimit: string = (params.gasLimit ?? '2300').toString();
  const creationTime: number =
    params.creationTime ?? Math.floor(Date.now() / 1000);
  const ttl: string = (params.ttl ?? '600').toString();
  const nonce: string = params.nonce ?? '';
  const targetChain: number = params.targetChain ?? 0;

  return {
    kind: 'NormalizedTransferParams',
    index,
    path,
    namespace,
    module,
    recipient,
    amount,
    targetChain,
    chainId: params.chainId,
    network: params.network,
    gasPrice,
    gasLimit,
    creationTime,
    ttl,
    nonce,
    txType,
  };
}

export interface SignTransferTxCommandArgs {
  readonly params?: TransferTxParams | NormalizedTransferParams;
  readonly txType?: TransactionType;
  readonly p1?: number;
  readonly rawChunkPayload?: Uint8Array;
}

export function buildTransferPayload(
  params: TransferTxParams | NormalizedTransferParams,
  txType: TransactionType = TransactionType.TRANSFER,
): Uint8Array {
  const normalized: NormalizedTransferParams = normalizeTransferParams(
    params,
    txType,
  );
  const pathBuffer: Uint8Array = serializeBip32Path(normalized.path);
  const txTypeByte: Uint8Array = new Uint8Array([normalized.txType]);

  const buffers: Uint8Array[] = [
    pathBuffer,
    txTypeByte,
    textPayload(normalized.recipient),
    textPayload(normalized.targetChain.toString()),
    textPayload(normalized.network),
    textPayload(normalized.amount),
    textPayload(normalized.namespace),
    textPayload(normalized.module),
    textPayload(normalized.gasPrice),
    textPayload(normalized.gasLimit),
    textPayload(normalized.creationTime.toString()),
    textPayload(normalized.chainId.toString()),
    textPayload(normalized.nonce),
    textPayload(normalized.ttl),
  ];

  return concatBuffers(buffers);
}

export function constructPactCommand(
  params: TransferTxParams | NormalizedTransferParams,
  txType: TransactionType,
  pubkey: HexString,
  signature: HexString,
): BuildTransactionResult {
  const normalized: NormalizedTransferParams = normalizeTransferParams(
    params,
    txType,
  );
  const {
    recipient,
    namespace: namespace_,
    module: module_,
    amount: amountStr,
    gasPrice,
    gasLimit,
    creationTime,
    ttl,
    nonce,
    network,
    chainId,
    targetChain,
  } = normalized;

  let cmd: string = `{"networkId":"${network}"`;
  if (normalized.txType === TransactionType.TRANSFER) {
    cmd += ',"payload":{"exec":{"data":{},"code":"';
    cmd +=
      namespace_ === ''
        ? '(coin.transfer'
        : `(${namespace_}.${module_}.transfer`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" ${amountStr})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amountStr}],"name":"${namespace_ === '' ? 'coin' : `${namespace_}.${module_}`}.TRANSFER"},{"args":[],"name":"coin.GAS"}]}]`;
  } else if (normalized.txType === TransactionType.TRANSFER_CREATE) {
    cmd += `,"payload":{"exec":{"data":{"ks":{"pred":"keys-all","keys":["${recipient}"]}},"code":"`;
    cmd +=
      namespace_ === ''
        ? '(coin.transfer-create'
        : `(${namespace_}.${module_}.transfer-create`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" (read-keyset \\"ks\\") ${amountStr})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amountStr}],"name":"${namespace_ === '' ? 'coin' : `${namespace_}.${module_}`}.TRANSFER"},{"args":[],"name":"coin.GAS"}]}]`;
  } else {
    const recipientChainId: string = targetChain.toString();
    cmd += `,"payload":{"exec":{"data":{"ks":{"pred":"keys-all","keys":["${recipient}"]}},"code":"`;
    cmd +=
      namespace_ === ''
        ? '(coin.transfer-crosschain'
        : `(${namespace_}.${module_}.transfer-crosschain`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" (read-keyset \\"ks\\") \\"${recipientChainId}\\" ${amountStr})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amountStr},"${recipientChainId}"],"name":"${namespace_ === '' ? 'coin' : `${namespace_}.${module_}`}.TRANSFER_XCHAIN"},{"args":[],"name":"coin.GAS"}]}]`;
  }
  cmd += `,"meta":{"creationTime":${creationTime},"ttl":${ttl},"gasLimit":${gasLimit},"chainId":"${chainId}","gasPrice":${gasPrice},"sender":"k:${pubkey}"},"nonce":"${nonce}"}`;

  const cmdHash: string = hash(cmd);

  return {
    pubkey,
    signature,
    pactPayload: {
      cmd,
      hash: cmdHash,
      sigs: [{ sig: signature }],
    },
  };
}

export class SignTransferTxCommand extends BaseKadenaCommand<
  BuildTransactionResult,
  SignTransferTxCommandArgs
> {
  public readonly name: string = 'SignTransferTxCommand';
  readonly #normalizedParams?: NormalizedTransferParams;

  constructor(args: SignTransferTxCommandArgs) {
    super(args);
    if (args.params && args.txType !== undefined) {
      this.#normalizedParams = normalizeTransferParams(
        args.params,
        args.txType,
      );
    }
  }

  public getApdu(): Apdu {
    let payload: Uint8Array;
    if (this.args.rawChunkPayload) {
      payload = this.args.rawChunkPayload;
    } else if (this.#normalizedParams) {
      payload = buildTransferPayload(
        this.#normalizedParams,
        this.#normalizedParams.txType,
      );
    } else {
      payload = new Uint8Array(0);
    }

    const p1: number = this.args.p1 ?? 0x00;

    return new ApduBuilder({
      cla: CLA_KADENA,
      ins: INS_SIGN_TRANSFER_TX,
      p1,
      p2: 0x00,
    })
      .addBufferToData(payload)
      .build();
  }

  protected parseData(
    data: Uint8Array,
    _response: ApduResponse,
  ): CommandResult<BuildTransactionResult, KadenaCommandErrorCode> {
    if (data.length < 96) {
      return CommandResultFactory({
        error: new InvalidStatusWordError(
          `Invalid transfer signature response length (${data.length} bytes). Expected at least 96 bytes.`,
        ),
      });
    }

    const signature: HexString = binToHex(data.subarray(0, 64));
    const pubkey: HexString = binToHex(data.subarray(64, 96));

    if (!this.#normalizedParams) {
      return CommandResultFactory({
        data: {
          pubkey,
          signature,
          pactPayload: {
            cmd: '',
            hash: '',
            sigs: [{ sig: signature }],
          },
        },
      });
    }

    const result: BuildTransactionResult = constructPactCommand(
      this.#normalizedParams,
      this.#normalizedParams.txType,
      pubkey,
      signature,
    );

    return CommandResultFactory({
      data: result,
    });
  }
}
