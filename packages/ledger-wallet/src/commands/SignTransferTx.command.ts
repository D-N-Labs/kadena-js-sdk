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
  type SignTransferTxCommandArgs,
  TransactionType,
  type TransferTxFields,
  type TransferTxParams,
} from '../types';
import { concatBuffers, textPayload } from '../utils';
import { BaseKadenaCommand } from './BaseKadena.command';

function formatDecimalAmount(amount: string | number): string {
  if (typeof amount === 'number') {
    return Number.isInteger(amount) ? `${amount}.0` : amount.toString();
  }
  return amount.includes('.') ? amount : `${amount}.0`;
}

export function toTransferTxFields(
  params: TransferTxParams,
  txType: TransactionType = TransactionType.TRANSFER,
): TransferTxFields {
  const { path } = resolveKadenaDerivationPath({
    index: params.index,
    path: params.path,
  });

  return {
    path,
    txType,
    recipient: params.recipient.startsWith('k:')
      ? params.recipient.substring(2)
      : params.recipient,
    targetChain: (params.targetChain ?? 0).toString(),
    network: params.network,
    amount: formatDecimalAmount(params.amount),
    namespace: params.namespace ?? '',
    module: params.module ?? '',
    gasPrice: (params.gasPrice ?? '1.0e-6').toString(),
    gasLimit: (params.gasLimit ?? '2300').toString(),
    creationTime: (
      params.creationTime ?? Math.floor(Date.now() / 1000)
    ).toString(),
    chainId: params.chainId.toString(),
    nonce: params.nonce ?? '',
    ttl: (params.ttl ?? '600').toString(),
  };
}

export function buildTransferPayload(fields: TransferTxFields): Uint8Array {
  return concatBuffers([
    serializeBip32Path(fields.path),
    new Uint8Array([fields.txType]),
    textPayload(fields.recipient),
    textPayload(fields.targetChain),
    textPayload(fields.network),
    textPayload(fields.amount),
    textPayload(fields.namespace),
    textPayload(fields.module),
    textPayload(fields.gasPrice),
    textPayload(fields.gasLimit),
    textPayload(fields.creationTime),
    textPayload(fields.chainId),
    textPayload(fields.nonce),
    textPayload(fields.ttl),
  ]);
}

export function constructPactCommand(
  fields: TransferTxFields,
  pubkey: HexString,
  signature: HexString,
): BuildTransactionResult {
  const {
    txType,
    recipient,
    namespace,
    module,
    amount: amountStr,
    gasPrice,
    gasLimit,
    creationTime,
    ttl,
    nonce,
    network,
    chainId,
    targetChain: recipientChainId,
  } = fields;

  let cmd: string = `{"networkId":"${network}"`;
  if (txType === TransactionType.TRANSFER) {
    cmd += ',"payload":{"exec":{"data":{},"code":"';
    cmd +=
      namespace === '' ? '(coin.transfer' : `(${namespace}.${module}.transfer`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" ${amountStr})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amountStr}],"name":"${namespace === '' ? 'coin' : `${namespace}.${module}`}.TRANSFER"},{"args":[],"name":"coin.GAS"}]}]`;
  } else if (txType === TransactionType.TRANSFER_CREATE) {
    cmd += `,"payload":{"exec":{"data":{"ks":{"pred":"keys-all","keys":["${recipient}"]}},"code":"`;
    cmd +=
      namespace === ''
        ? '(coin.transfer-create'
        : `(${namespace}.${module}.transfer-create`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" (read-keyset \\"ks\\") ${amountStr})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amountStr}],"name":"${namespace === '' ? 'coin' : `${namespace}.${module}`}.TRANSFER"},{"args":[],"name":"coin.GAS"}]}]`;
  } else {
    cmd += `,"payload":{"exec":{"data":{"ks":{"pred":"keys-all","keys":["${recipient}"]}},"code":"`;
    cmd +=
      namespace === ''
        ? '(coin.transfer-crosschain'
        : `(${namespace}.${module}.transfer-crosschain`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" (read-keyset \\"ks\\") \\"${recipientChainId}\\" ${amountStr})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amountStr},"${recipientChainId}"],"name":"${namespace === '' ? 'coin' : `${namespace}.${module}`}.TRANSFER_XCHAIN"},{"args":[],"name":"coin.GAS"}]}]`;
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
  public readonly payload: Uint8Array;
  readonly #fields?: TransferTxFields;

  constructor(args: SignTransferTxCommandArgs) {
    super(args);
    if (args.params && args.txType !== undefined) {
      this.#fields = toTransferTxFields(args.params, args.txType);
    }
    this.payload =
      args.rawChunkPayload ??
      (this.#fields ? buildTransferPayload(this.#fields) : new Uint8Array(0));
  }

  public getApdu(): Apdu {
    return new ApduBuilder({
      cla: CLA_KADENA,
      ins: INS_SIGN_TRANSFER_TX,
      p1: this.args.p1 ?? 0x00,
      p2: 0x00,
    })
      .addBufferToData(this.payload)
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

    if (!this.#fields) {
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

    return CommandResultFactory({
      data: constructPactCommand(this.#fields, pubkey, signature),
    });
  }
}
