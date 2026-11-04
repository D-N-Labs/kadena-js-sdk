import type { HexString } from '@dn-labs/kadena-types/encoding';

export enum TransactionType {
  TRANSFER,
  TRANSFER_CREATE,
  TRANSFER_CROSSCHAIN,
}

// @todo: replace with actual pact types from the kadena-client

export interface PactCommandPayload {
  readonly cmd: string;
  readonly hash: string;
  readonly sigs: Signature[];
}

export type Signature = {
  readonly sig: string;
};

export type TransferTextField = Exclude<
  keyof TransferTxFields,
  'path' | 'txType'
>;

export interface TransferTxParams {
  readonly index?: number;
  readonly path?: string;
  readonly namespace?: string;
  readonly module?: string;
  readonly recipient: string;
  readonly amount: string | number;
  readonly targetChain?: number;
  readonly chainId: number;
  readonly network: string;
  readonly gasPrice?: string | number;
  readonly gasLimit?: string | number;
  readonly creationTime?: number;
  readonly ttl?: string | number;
  readonly nonce?: string;
}

export interface TransferTxFields {
  readonly path: string;
  readonly txType: TransactionType;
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

export interface SignTransferTxCommandArgs {
  readonly params?: TransferTxParams;
  readonly txType?: TransactionType;
  readonly p1?: number;
  readonly rawChunkPayload?: Uint8Array;
}

export interface TransferCrossChainTxParams extends TransferTxParams {
  readonly targetChain?: number;
}

export interface BuildTransactionResult {
  readonly pubkey: HexString;
  readonly signature: HexString;
  readonly pactPayload: PactCommandPayload;
}
