import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  binToHex,
  hash,
  hashBin,
  verifySig,
} from '@dn-labs/kadena-utils/crypto';
import {
  ApduBuilder,
  type ApduResponse,
  CommandUtils,
} from '@ledgerhq/device-management-kit';
import { describe, expect, test } from 'vitest';
import {
  buildTransferPayload,
  buildTxPayload,
  constructPactCommand,
  toTransferTxFields,
} from '../commands';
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
  SW_DEVICE_LOCKED,
  SW_INS_NOT_SUPPORTED,
  SW_OK,
  SW_USER_REJECTED,
  SW_WRONG_P1P2,
} from '../constants';
import { serializeBip32Path } from '../path';
import {
  type BuildTransactionResult,
  type TransferTxFields,
  type TransferTxParams,
} from '../types';
import { streamChunkedApdu } from '../utils';
import {
  createInMemoryTransport,
  type InMemoryTransportAdapter,
} from './fakes';

describe('InMemoryApduTransport', (): void => {
  test('processes INS_GET_VERSION, INS_GET_PUBLIC_KEY, INS_PROMPT_PUBLIC_KEY, and INS_SIGN_HASH APDU frames', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport({
      appName: 'Kadena',
      appVersion: '2.0.0',
    });

    const versionApdu: Uint8Array = new ApduBuilder({
      cla: CLA_KADENA,
      ins: INS_GET_VERSION,
      p1: 0x00,
      p2: 0x00,
    })
      .build()
      .getRawApdu();
    const versionRes: ApduResponse = await transport.handleRawApdu(versionApdu);
    expect(CommandUtils.isSuccessResponse(versionRes)).toBe(true);
    expect(versionRes.data[0]).toBe(0x01);

    const pathBuffer: Uint8Array = serializeBip32Path("m/44'/626'/0'");
    const getPkApdu: Uint8Array = new ApduBuilder({
      cla: CLA_KADENA,
      ins: INS_GET_PUBLIC_KEY,
      p1: 0x00,
      p2: 0x00,
    })
      .addBufferToData(pathBuffer)
      .build()
      .getRawApdu();
    const getPkRes: ApduResponse = await transport.handleRawApdu(getPkApdu);
    expect(CommandUtils.isSuccessResponse(getPkRes)).toBe(true);
    expect(getPkRes.data[0]).toBe(32);
    const derivedPubKey: string = binToHex(getPkRes.data.subarray(1, 33));
    expect(derivedPubKey).toBe(transport.getPublicKey(0));

    const promptPkApdu: Uint8Array = new ApduBuilder({
      cla: CLA_KADENA,
      ins: INS_PROMPT_PUBLIC_KEY,
      p1: 0x00,
      p2: 0x00,
    })
      .addBufferToData(pathBuffer)
      .build()
      .getRawApdu();
    const promptPkRes: ApduResponse =
      await transport.handleRawApdu(promptPkApdu);
    expect(CommandUtils.isSuccessResponse(promptPkRes)).toBe(true);
    expect(binToHex(promptPkRes.data.subarray(1, 33))).toBe(derivedPubKey);

    const digest: Uint8Array = hashBin('sample-hash-input');
    const signHashPayload: Uint8Array = new Uint8Array(
      digest.length + pathBuffer.length,
    );
    signHashPayload.set(digest, 0);
    signHashPayload.set(pathBuffer, digest.length);

    const signHashApdu: Uint8Array = new ApduBuilder({
      cla: CLA_KADENA,
      ins: INS_SIGN_HASH,
      p1: 0x00,
      p2: 0x00,
    })
      .addBufferToData(signHashPayload)
      .build()
      .getRawApdu();
    const signHashRes: ApduResponse =
      await transport.handleRawApdu(signHashApdu);
    expect(CommandUtils.isSuccessResponse(signHashRes)).toBe(true);
    expect(signHashRes.data).toHaveLength(64);
    expect(verifySig(digest, signHashRes.data, derivedPubKey)).toBe(true);
  });

  test('accumulates multi-chunk INS_SIGN_TX APDU streams (P1=0x00 followed by P1=0x80) and verifies signature', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const largeTx: string = `(coin.transfer "k:${'a'.repeat(64)}" "k:${'b'.repeat(64)}" 100.0) ; ${'x'.repeat(450)}`;
    const payload: Uint8Array = buildTxPayload("m/44'/626'/0'", largeTx);

    const finalRes: ApduResponse = await streamChunkedApdu(
      (rawApdu: Uint8Array): Promise<ApduResponse> =>
        transport.handleRawApdu(rawApdu),
      {
        ins: INS_SIGN_TX,
        payload,
      },
    );

    expect(CommandUtils.isSuccessResponse(finalRes)).toBe(true);
    expect(finalRes.data).toHaveLength(64);
    expect(transport.sentApdus.length).toBe(3);
    expect(transport.sentApdus[0]?.p1).toBe(P1_FIRST_CHUNK);
    expect(transport.sentApdus[1]?.p1).toBe(P1_FIRST_CHUNK);
    expect(transport.sentApdus[2]?.p1).toBe(P1_LAST_CHUNK);

    const expectedDigest: Uint8Array = hashBin(largeTx);
    expect(
      verifySig(expectedDigest, finalRes.data, transport.getPublicKey(0)),
    ).toBe(true);
  });

  test('accumulates multi-chunk structured transfer streams across INS_SIGN_TRANSFER_TX, INS_SIGN_TRANSFER_CREATE_TX, and INS_SIGN_TRANSFER_CROSSCHAIN_TX', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const params: TransferTxParams = {
      path: "m/44'/626'/0'",
      recipient: `k:${'c'.repeat(64)}`,
      amount: '42.5',
      chainId: 0,
      targetChain: 1,
      network: 'mainnet01',
      namespace: 'free',
      module: 'custom-fungible-token-contract',
      nonce: `nonce-${'n'.repeat(180)}`,
      creationTime: 1700000500,
    };

    const instructions: ReadonlyArray<{
      readonly ins: number;
      readonly txType: number;
    }> = [
      { ins: INS_SIGN_TRANSFER_TX, txType: 0 },
      { ins: INS_SIGN_TRANSFER_CREATE_TX, txType: 1 },
      { ins: INS_SIGN_TRANSFER_CROSSCHAIN_TX, txType: 2 },
    ];

    for (const { ins, txType } of instructions) {
      transport.clearSentApdus();
      const fields: TransferTxFields = toTransferTxFields(params, txType);
      const payload: Uint8Array = buildTransferPayload(fields);
      expect(payload.length).toBeGreaterThan(230);

      const res: ApduResponse = await streamChunkedApdu(
        (rawApdu: Uint8Array): Promise<ApduResponse> =>
          transport.handleRawApdu(rawApdu),
        {
          ins,
          payload,
        },
      );

      expect(CommandUtils.isSuccessResponse(res)).toBe(true);
      expect(res.data).toHaveLength(96);
      expect(transport.sentApdus.length).toBeGreaterThan(1);
      expect(transport.sentApdus[0]?.p1).toBe(P1_FIRST_CHUNK);
      expect(transport.sentApdus[transport.sentApdus.length - 1]?.p1).toBe(
        P1_LAST_CHUNK,
      );

      const sigHex: HexString = binToHex(res.data.subarray(0, 64));
      const pubKeyHex: HexString = binToHex(res.data.subarray(64, 96));
      expect(pubKeyHex).toBe(transport.getPublicKey(0));

      const built: BuildTransactionResult = constructPactCommand(
        fields,
        pubKeyHex,
        sigHex,
      );
      expect(hash(built.pactPayload.cmd)).toBe(built.pactPayload.hash);
      expect(verifySig(hashBin(built.pactPayload.cmd), sigHex, pubKeyHex)).toBe(
        true,
      );
    }
  });

  test('returns configured APDU error status words on specific chunks or instructions', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport({
      chunkStatusWords: {
        [INS_SIGN_TX]: {
          1: SW_DATA_INVALID,
        },
      },
    });

    const largeTx: string = 'x'.repeat(500);
    const payload: Uint8Array = buildTxPayload("m/44'/626'/0'", largeTx);
    const chunk0: Uint8Array = payload.subarray(0, 230);
    const chunk1: Uint8Array = payload.subarray(230, 460);

    const res0: ApduResponse = await transport.handleRawApdu(
      new ApduBuilder({
        cla: CLA_KADENA,
        ins: INS_SIGN_TX,
        p1: P1_FIRST_CHUNK,
        p2: 0x00,
      })
        .addBufferToData(chunk0)
        .build()
        .getRawApdu(),
    );
    expect(res0.statusCode).toEqual(
      new Uint8Array([(SW_OK >> 8) & 0xff, SW_OK & 0xff]),
    );

    const res1: ApduResponse = await transport.handleRawApdu(
      new ApduBuilder({
        cla: CLA_KADENA,
        ins: INS_SIGN_TX,
        p1: P1_FIRST_CHUNK,
        p2: 0x00,
      })
        .addBufferToData(chunk1)
        .build()
        .getRawApdu(),
    );
    expect(res1.statusCode).toEqual(
      new Uint8Array([(SW_DATA_INVALID >> 8) & 0xff, SW_DATA_INVALID & 0xff]),
    );

    transport.clearErrors();
    transport.setInstructionError(INS_SIGN_HASH, SW_USER_REJECTED);
    const hashRes: ApduResponse = await transport.handleRawApdu(
      new ApduBuilder({
        cla: CLA_KADENA,
        ins: INS_SIGN_HASH,
        p1: 0x00,
        p2: 0x00,
      })
        .addBufferToData(new Uint8Array(45))
        .build()
        .getRawApdu(),
    );
    expect(hashRes.statusCode).toEqual(
      new Uint8Array([(SW_USER_REJECTED >> 8) & 0xff, SW_USER_REJECTED & 0xff]),
    );

    transport.clearErrors();
    transport.setNextError(SW_DEVICE_LOCKED);
    const nextErrRes: ApduResponse = await transport.handleRawApdu(
      new ApduBuilder({
        cla: CLA_KADENA,
        ins: INS_GET_VERSION,
        p1: 0x00,
        p2: 0x00,
      })
        .build()
        .getRawApdu(),
    );
    expect(nextErrRes.statusCode).toEqual(
      new Uint8Array([(SW_DEVICE_LOCKED >> 8) & 0xff, SW_DEVICE_LOCKED & 0xff]),
    );
  });

  test('rejects unsupported CLA, unsupported INS, and invalid P1/P2 headers', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();

    const badClaRes: ApduResponse = await transport.handleRawApdu(
      new ApduBuilder({
        cla: 0x99,
        ins: INS_GET_VERSION,
        p1: 0x00,
        p2: 0x00,
      })
        .build()
        .getRawApdu(),
    );
    expect(badClaRes.statusCode).toEqual(
      new Uint8Array([
        (SW_CLA_NOT_SUPPORTED >> 8) & 0xff,
        SW_CLA_NOT_SUPPORTED & 0xff,
      ]),
    );

    const badInsRes: ApduResponse = await transport.handleRawApdu(
      new ApduBuilder({
        cla: CLA_KADENA,
        ins: 0xff,
        p1: 0x00,
        p2: 0x00,
      })
        .build()
        .getRawApdu(),
    );
    expect(badInsRes.statusCode).toEqual(
      new Uint8Array([
        (SW_INS_NOT_SUPPORTED >> 8) & 0xff,
        SW_INS_NOT_SUPPORTED & 0xff,
      ]),
    );

    const badP1P2Res: ApduResponse = await transport.handleRawApdu(
      new ApduBuilder({
        cla: CLA_KADENA,
        ins: INS_GET_PUBLIC_KEY,
        p1: 0x01,
        p2: 0x00,
      })
        .addBufferToData(serializeBip32Path("m/44'/626'/0'"))
        .build()
        .getRawApdu(),
    );
    expect(badP1P2Res.statusCode).toEqual(
      new Uint8Array([(SW_WRONG_P1P2 >> 8) & 0xff, SW_WRONG_P1P2 & 0xff]),
    );
  });
});
