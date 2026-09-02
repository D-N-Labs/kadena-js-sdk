import type { HexString } from '@dn-labs/kadena-types/encoding';
import { binToHex, hash } from '@dn-labs/kadena-utils/crypto';
import {
  type Apdu,
  ApduBuilder,
  type ApduResponse,
  type Command,
  type CommandResult,
  CommandResultFactory,
  CommandUtils,
  InvalidStatusWordError,
} from '@ledgerhq/device-management-kit';
import { CLA_KADENA, INS_SIGN_TRANSFER_TX } from '../constants';
import { type KadenaCommandErrorCode, handleKadenaApduError } from '../errors';
import { serializeBip32Path } from '../path';

// @todo change this to pact types
export interface TransferTxParams {
  readonly path?: string;
  readonly namespace?: string;
  readonly module?: string;
  readonly recipient: string;
  readonly amount: string | number;
  readonly chainId: number;
  readonly network: string;
  readonly gasPrice?: string | number;
  readonly gasLimit?: string | number;
  readonly creationTime?: number;
  readonly ttl?: string | number;
  readonly nonce?: string;
}

export interface TransferCrossChainTxParams extends TransferTxParams {
  readonly targetChain?: number;
}

// @todo change this to the pact command type
export interface BuildTransactionResult {
  readonly pubkey: HexString;
  readonly signature: HexString;
  readonly pact_command: {
    readonly cmd: string;
    readonly hash: string;
    readonly sigs: Array<{ readonly sig: string }>;
  };
}

export interface SignTransferTxCommandArgs {
  readonly params?: TransferTxParams;
  readonly txType?: number;
  readonly p1?: number;
  readonly rawChunkPayload?: Uint8Array;
}

export function textPayload(txt: string): Uint8Array {
  const bytes: Uint8Array = new TextEncoder().encode(txt);
  const out: Uint8Array = new Uint8Array(1 + bytes.length);
  out[0] = bytes.length;
  out.set(bytes, 1);
  return out;
}

export function concatBuffers(buffers: readonly Uint8Array[]): Uint8Array {
  const total: number = buffers.reduce(
    (acc: number, b: Uint8Array) => acc + b.length,
    0,
  );
  const out: Uint8Array = new Uint8Array(total);
  let offset: number = 0;
  for (const b of buffers) {
    out.set(b, offset);
    offset += b.length;
  }
  return out;
}

export function buildTransferPayload(
  params: TransferTxParams,
  txType: number,
): Uint8Array {
  const path: string = params.path ?? "m/44'/626'/0'";
  const pathBuffer: Uint8Array = serializeBip32Path(path);

  const recipient: string = params.recipient.startsWith('k:')
    ? params.recipient.substring(2)
    : params.recipient;

  const namespace_: string = params.namespace ?? '';
  const module_: string = params.module ?? '';
  const amountStr: string =
    typeof params.amount === 'number'
      ? Number.isInteger(params.amount)
        ? `${params.amount}.0`
        : params.amount.toString()
      : params.amount.includes('.')
        ? params.amount
        : `${params.amount}.0`;

  const gasPrice: string = (params.gasPrice ?? '1.0e-6').toString();
  const gasLimit: string = (params.gasLimit ?? '2300').toString();
  const creationTime: string = (
    params.creationTime ?? Math.floor(Date.now() / 1000)
  ).toString();
  const ttl: string = (params.ttl ?? '600').toString();
  const nonce: string = params.nonce ?? '';
  const txTypeByte: Uint8Array = new Uint8Array([txType]);

  const targetChain: number = params.targetChain ?? params.targetChain ?? 0;

  const buffers: Uint8Array[] = [
    pathBuffer,
    txTypeByte,
    textPayload(recipient),
    textPayload(targetChain.toString()),
    textPayload(params.network),
    textPayload(amountStr),
    textPayload(namespace_),
    textPayload(module_),
    textPayload(gasPrice),
    textPayload(gasLimit),
    textPayload(creationTime),
    textPayload(params.chainId.toString()),
    textPayload(nonce),
    textPayload(ttl),
  ];

  return concatBuffers(buffers);
}

export function constructPactCommand(
  params: TransferTxParams,
  txType: number,
  pubkey: HexString,
  signature: HexString,
): BuildTransactionResult {
  const recipient: string = params.recipient.startsWith('k:')
    ? params.recipient.substring(2)
    : params.recipient;

  const namespace_: string = params.namespace ?? '';
  const module_: string = params.module ?? '';
  const amountStr: string =
    typeof params.amount === 'number'
      ? Number.isInteger(params.amount)
        ? `${params.amount}.0`
        : params.amount.toString()
      : params.amount.includes('.')
        ? params.amount
        : `${params.amount}.0`;

  const gasPrice: string = (params.gasPrice ?? '1.0e-6').toString();
  const gasLimit: string = (params.gasLimit ?? '2300').toString();
  const creationTime: string = (
    params.creationTime ?? Math.floor(Date.now() / 1000)
  ).toString();
  const ttl: string = (params.ttl ?? '600').toString();
  const nonce: string = params.nonce ?? '';
  const targetChain: number = params.targetChain ?? params.targetChain ?? 0;
  const recipientChainId: string = targetChain.toString();

  let cmd: string = `{"networkId":"${params.network}"`;
  if (txType === 0) {
    cmd += ',"payload":{"exec":{"data":{},"code":"';
    cmd +=
      namespace_ === ''
        ? '(coin.transfer'
        : `(${namespace_}.${module_}.transfer`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" ${amountStr})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amountStr}],"name":"${namespace_ === '' ? 'coin' : `${namespace_}.${module_}`}.TRANSFER"},{"args":[],"name":"coin.GAS"}]}]`;
  } else if (txType === 1) {
    cmd += `,"payload":{"exec":{"data":{"ks":{"pred":"keys-all","keys":["${recipient}"]}},"code":"`;
    cmd +=
      namespace_ === ''
        ? '(coin.transfer-create'
        : `(${namespace_}.${module_}.transfer-create`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" (read-keyset \\"ks\\") ${amountStr})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amountStr}],"name":"${namespace_ === '' ? 'coin' : `${namespace_}.${module_}`}.TRANSFER"},{"args":[],"name":"coin.GAS"}]}]`;
  } else {
    cmd += `,"payload":{"exec":{"data":{"ks":{"pred":"keys-all","keys":["${recipient}"]}},"code":"`;
    cmd +=
      namespace_ === ''
        ? '(coin.transfer-crosschain'
        : `(${namespace_}.${module_}.transfer-crosschain`;
    cmd += ` \\"k:${pubkey}\\" \\"k:${recipient}\\" (read-keyset \\"ks\\") \\"${recipientChainId}\\" ${amountStr})"}},"signers":[{"pubKey":"${pubkey}","clist":[{"args":["k:${pubkey}","k:${recipient}",${amountStr},"${recipientChainId}"],"name":"${namespace_ === '' ? 'coin' : `${namespace_}.${module_}`}.TRANSFER_XCHAIN"},{"args":[],"name":"coin.GAS"}]}]`;
  }
  cmd += `,"meta":{"creationTime":${creationTime},"ttl":${ttl},"gasLimit":${gasLimit},"chainId":"${params.chainId}","gasPrice":${gasPrice},"sender":"k:${pubkey}"},"nonce":"${nonce}"}`;

  const cmdHash: string = hash(cmd);

  return {
    pubkey,
    signature,
    pact_command: {
      cmd,
      hash: cmdHash,
      sigs: [{ sig: signature }],
    },
  };
}

export class SignTransferTxCommand implements Command<
  BuildTransactionResult,
  SignTransferTxCommandArgs,
  KadenaCommandErrorCode
> {
  public readonly name: string = 'SignTransferTxCommand';
  public readonly args: SignTransferTxCommandArgs;

  constructor(args: SignTransferTxCommandArgs) {
    this.args = args;
  }

  public getApdu(): Apdu {
    let payload: Uint8Array;
    if (this.args.rawChunkPayload) {
      payload = this.args.rawChunkPayload;
    } else if (this.args.params && this.args.txType !== undefined) {
      payload = buildTransferPayload(this.args.params, this.args.txType);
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

  public parseResponse(
    response: ApduResponse,
  ): CommandResult<BuildTransactionResult, KadenaCommandErrorCode> {
    if (!CommandUtils.isSuccessResponse(response)) {
      return CommandResultFactory({
        error: handleKadenaApduError(response),
      });
    }

    const data: Uint8Array = response.data;
    if (data.length < 96) {
      return CommandResultFactory({
        error: new InvalidStatusWordError(
          `Invalid transfer signature response length (${data.length} bytes). Expected at least 96 bytes.`,
        ),
      });
    }

    const signature: HexString = binToHex(data.subarray(0, 64));
    const pubkey: HexString = binToHex(data.subarray(64, 96));

    if (!this.args.params || this.args.txType === undefined) {
      return CommandResultFactory({
        data: {
          pubkey,
          signature,
          pact_command: {
            cmd: '',
            hash: '',
            sigs: [{ sig: signature }],
          },
        },
      });
    }

    const result: BuildTransactionResult = constructPactCommand(
      this.args.params,
      this.args.txType,
      pubkey,
      signature,
    );

    return CommandResultFactory({
      data: result,
    });
  }
}
