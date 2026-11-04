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

export type TransferTextField = Exclude<
  keyof TransferTxFields,
  'path' | 'txType'
>;

export const TRANSFER_TEXT_FIELD_ORDER: readonly TransferTextField[] = [
  'recipient',
  'targetChain',
  'network',
  'amount',
  'namespace',
  'module',
  'gasPrice',
  'gasLimit',
  'creationTime',
  'chainId',
  'nonce',
  'ttl',
];

export function buildTransferPayload(fields: TransferTxFields): Uint8Array {
  return concatBuffers([
    serializeBip32Path(fields.path),
    new Uint8Array([fields.txType]),
    ...TRANSFER_TEXT_FIELD_ORDER.map((key: TransferTextField): Uint8Array =>
      textPayload(fields[key]),
    ),
  ]);
}

export function buildTransferPactCmd(
  fields: TransferTxFields,
  pubkey: HexString,
): string {
  const {
    txType,
    recipient,
    namespace,
    module,
    amount,
    gasPrice,
    gasLimit,
    creationTime,
    ttl,
    nonce,
    network,
    chainId,
    targetChain,
  } = fields;

  const fungible: string = namespace === '' ? 'coin' : `${namespace}.${module}`;
  const sender: string = `k:${pubkey}`;
  const receiver: string = `k:${recipient}`;
  const keysetData: string = `{"ks":{"pred":"keys-all","keys":["${recipient}"]}}`;

  let data: string;
  let code: string;
  let capability: string;
  switch (txType) {
    case TransactionType.TRANSFER:
      data = '{}';
      code = `(${fungible}.transfer \\"${sender}\\" \\"${receiver}\\" ${amount})`;
      capability = `{"args":["${sender}","${receiver}",${amount}],"name":"${fungible}.TRANSFER"}`;
      break;
    case TransactionType.TRANSFER_CREATE:
      data = keysetData;
      code = `(${fungible}.transfer-create \\"${sender}\\" \\"${receiver}\\" (read-keyset \\"ks\\") ${amount})`;
      capability = `{"args":["${sender}","${receiver}",${amount}],"name":"${fungible}.TRANSFER"}`;
      break;
    default:
      data = keysetData;
      code = `(${fungible}.transfer-crosschain \\"${sender}\\" \\"${receiver}\\" (read-keyset \\"ks\\") \\"${targetChain}\\" ${amount})`;
      capability = `{"args":["${sender}","${receiver}",${amount},"${targetChain}"],"name":"${fungible}.TRANSFER_XCHAIN"}`;
      break;
  }

  return (
    `{"networkId":"${network}"` +
    `,"payload":{"exec":{"data":${data},"code":"${code}"}}` +
    `,"signers":[{"pubKey":"${pubkey}","clist":[${capability},{"args":[],"name":"coin.GAS"}]}]` +
    `,"meta":{"creationTime":${creationTime},"ttl":${ttl},"gasLimit":${gasLimit},"chainId":"${chainId}","gasPrice":${gasPrice},"sender":"${sender}"}` +
    `,"nonce":"${nonce}"}`
  );
}

export function constructPactCommand(
  fields: TransferTxFields,
  pubkey: HexString,
  signature: HexString,
): BuildTransactionResult {
  const cmd: string = buildTransferPactCmd(fields, pubkey);
  return {
    pubkey,
    signature,
    pactPayload: {
      cmd,
      hash: hash(cmd),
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
