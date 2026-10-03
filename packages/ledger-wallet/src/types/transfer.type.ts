import type { HexString } from '@dn-labs/kadena-types/encoding';

// @todo: replace with actual pact types from the kadena-client

export interface PactCommandPayload {
  readonly cmd: string;
  readonly hash: string;
  readonly sigs: Signature[];
}

export type Signature = {
  readonly sig: string;
};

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

export interface BuildTransactionResult {
  readonly pubkey: HexString;
  readonly signature: HexString;
  readonly pact_command: PactCommandPayload;
}
