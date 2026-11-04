import {
  type Apdu,
  ApduResponse,
  type CommandResult,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import { describe, expect, it } from 'vitest';
import {
  GetPublicKeyCommand,
  type GetPublicKeyResult,
  SignHashCommand,
  SignTransferTxCommand,
  SignTxCommand,
} from '../commands';
import {
  CLA_KADENA,
  INS_GET_PUBLIC_KEY,
  INS_PROMPT_PUBLIC_KEY,
  INS_SIGN_HASH,
  INS_SIGN_TRANSFER_TX,
  INS_SIGN_TX,
  SW_DEVICE_LOCKED,
  SW_OK,
  SW_USER_REJECTED,
} from '../constants';
import { KadenaCommandError, type KadenaCommandErrorCode } from '../errors';
import {
  type BuildTransactionResult,
  TransactionType,
  type TransferTxParams,
} from '../types';

function makeApduResponse(
  data: Uint8Array,
  statusCodeNum: number = SW_OK,
): ApduResponse {
  const statusCode: Uint8Array = new Uint8Array([
    (statusCodeNum >> 8) & 0xff,
    statusCodeNum & 0xff,
  ]);
  return new ApduResponse({ data, statusCode });
}

describe('Kadena DMK Custom Commands', (): void => {
  describe('GetPublicKeyCommand', (): void => {
    it('creates correct APDU for silent get public key', (): void => {
      const command: GetPublicKeyCommand = new GetPublicKeyCommand({
        path: "m/44'/626'/0'",
      });
      const apdu: Apdu = command.getApdu();
      expect(apdu.cla).toBe(CLA_KADENA);
      expect(apdu.ins).toBe(INS_GET_PUBLIC_KEY);
      expect(apdu.data.length).toBe(13); // 1 length + 3 * 4 bytes
    });

    it('creates correct APDU for prompt verify address', (): void => {
      const command: GetPublicKeyCommand = new GetPublicKeyCommand({
        path: "m/44'/626'/0'",
        prompt: true,
      });
      const apdu: Apdu = command.getApdu();
      expect(apdu.cla).toBe(CLA_KADENA);
      expect(apdu.ins).toBe(INS_PROMPT_PUBLIC_KEY);
      expect(apdu.data.length).toBe(13);
    });

    it('parses length-prefixed public key and address response', (): void => {
      const command: GetPublicKeyCommand = new GetPublicKeyCommand({
        path: "m/44'/626'/0'",
      });
      const pubKey: Uint8Array = new Uint8Array(32).fill(0xab);
      const address: Uint8Array = new TextEncoder().encode('k:abcdef');
      const data: Uint8Array = new Uint8Array(1 + 32 + 1 + address.length);
      data[0] = 32;
      data.set(pubKey, 1);
      data[33] = address.length;
      data.set(address, 34);

      const response: ApduResponse = makeApduResponse(data, SW_OK);
      const result: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(true);
      if (isSuccessCommandResult(result)) {
        expect(result.data.publicKey).toBe('ab'.repeat(32));
        expect(result.data.address).toBe('k:abcdef');
      }
    });

    it('parses length-prefixed public key without address payload', (): void => {
      const command: GetPublicKeyCommand = new GetPublicKeyCommand({
        path: "m/44'/626'/0'",
      });
      const pubKey: Uint8Array = new Uint8Array(32).fill(0xcd);
      const data: Uint8Array = new Uint8Array(1 + 32);
      data[0] = 32;
      data.set(pubKey, 1);

      const response: ApduResponse = makeApduResponse(data, SW_OK);
      const result: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(true);
      if (isSuccessCommandResult(result)) {
        expect(result.data.publicKey).toBe('cd'.repeat(32));
        expect(result.data.address).toBe(`k:${'cd'.repeat(32)}`);
      }
    });

    it('parses raw 32-byte public key response', (): void => {
      const command: GetPublicKeyCommand = new GetPublicKeyCommand({
        path: "m/44'/626'/0'",
      });
      const pubKey: Uint8Array = new Uint8Array(32).fill(0x11);
      const response: ApduResponse = makeApduResponse(pubKey, SW_OK);
      const result: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(true);
      if (isSuccessCommandResult(result)) {
        expect(result.data.publicKey).toBe('11'.repeat(32));
        expect(result.data.address).toBe(`k:${'11'.repeat(32)}`);
      }
    });

    it('handles GetPublicKeyCommand with prompt: true', (): void => {
      const command: GetPublicKeyCommand = new GetPublicKeyCommand({
        path: "m/44'/626'/0'",
        prompt: true,
      });
      const pubKey: Uint8Array = new Uint8Array(32).fill(0x22);
      const address: Uint8Array = new TextEncoder().encode('k:addr');
      const data: Uint8Array = new Uint8Array(1 + 32 + 1 + address.length);
      data[0] = 32;
      data.set(pubKey, 1);
      data[33] = address.length;
      data.set(address, 34);

      const res1: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        command.parseResponse(makeApduResponse(data, SW_OK));
      expect(isSuccessCommandResult(res1)).toBe(true);

      const res2: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        command.parseResponse(makeApduResponse(pubKey, SW_OK));
      expect(isSuccessCommandResult(res2)).toBe(true);

      const res3: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        command.parseResponse(makeApduResponse(new Uint8Array(10), SW_OK));
      expect(isSuccessCommandResult(res3)).toBe(false);

      const res4: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        command.parseResponse(
          makeApduResponse(new Uint8Array(0), SW_USER_REJECTED),
        );
      expect(isSuccessCommandResult(res4)).toBe(false);
    });

    it('handles device locked error', (): void => {
      const command: GetPublicKeyCommand = new GetPublicKeyCommand({
        path: "m/44'/626'/0'",
      });
      const response: ApduResponse = makeApduResponse(
        new Uint8Array(0),
        SW_DEVICE_LOCKED,
      );
      const result: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(false);
      if (!isSuccessCommandResult(result)) {
        expect((result.error as KadenaCommandError).errorCode).toBe('5515');
      }
    });

    it('handles invalid short public key response', (): void => {
      const command: GetPublicKeyCommand = new GetPublicKeyCommand({
        path: "m/44'/626'/0'",
      });
      const response: ApduResponse = makeApduResponse(
        new Uint8Array(10),
        SW_OK,
      );
      const result: CommandResult<GetPublicKeyResult, KadenaCommandErrorCode> =
        command.parseResponse(response);
      expect(isSuccessCommandResult(result)).toBe(false);
    });
  });

  describe('SignHashCommand', (): void => {
    it('creates correct APDU with 32-byte hash and path', (): void => {
      const hash: Uint8Array = new Uint8Array(32).fill(0x42);
      const command: SignHashCommand = new SignHashCommand({
        path: "m/44'/626'/0'",
        hash,
      });
      const apdu: Apdu = command.getApdu();

      expect(apdu.cla).toBe(CLA_KADENA);
      expect(apdu.ins).toBe(INS_SIGN_HASH);
      expect(apdu.data.length).toBe(32 + 13);
      expect(apdu.data.subarray(0, 32)).toEqual(hash);
    });

    it('throws error if hash length is not 32 bytes', (): void => {
      expect((): void => {
        new SignHashCommand({
          path: "m/44'/626'/0'",
          hash: new Uint8Array(20),
        });
      }).toThrow('Invalid hash length');
    });

    it('parses valid 64-byte signature response', (): void => {
      const command: SignHashCommand = new SignHashCommand({
        path: "m/44'/626'/0'",
        hash: new Uint8Array(32),
      });
      const signature: Uint8Array = new Uint8Array(64).fill(0x99);
      const response: ApduResponse = makeApduResponse(signature, SW_OK);
      const result: CommandResult<Uint8Array, KadenaCommandErrorCode> =
        command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(true);
      if (isSuccessCommandResult(result)) {
        expect(result.data).toEqual(signature);
      }
    });

    it('handles invalid signature length', (): void => {
      const command: SignHashCommand = new SignHashCommand({
        path: "m/44'/626'/0'",
        hash: new Uint8Array(32),
      });
      const response: ApduResponse = makeApduResponse(
        new Uint8Array(32),
        SW_OK,
      );
      const result: CommandResult<Uint8Array, KadenaCommandErrorCode> =
        command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(false);
    });
  });

  describe('SignTxCommand', (): void => {
    it('creates correct APDU with transaction buffer and path', (): void => {
      const command: SignTxCommand = new SignTxCommand({
        path: "m/44'/626'/0'",
        tx: '(coin.transfer ...)',
      });
      const apdu: Apdu = command.getApdu();

      expect(apdu.cla).toBe(CLA_KADENA);
      expect(apdu.ins).toBe(INS_SIGN_TX);
      expect(apdu.p1).toBe(0x00);
      expect(apdu.data.length).toBeGreaterThan(17);
    });

    it('creates APDU with rawChunkPayload if provided', (): void => {
      const chunk: Uint8Array = new Uint8Array([1, 2, 3]);
      const command: SignTxCommand = new SignTxCommand({
        rawChunkPayload: chunk,
        p1: 0x00,
      });
      const apdu: Apdu = command.getApdu();
      expect(apdu.data).toEqual(chunk);
      expect(apdu.p1).toBe(0x00);
    });

    it('creates empty APDU data if no args given', (): void => {
      const command: SignTxCommand = new SignTxCommand({});
      const apdu: Apdu = command.getApdu();
      expect(apdu.data.length).toBe(0);
    });

    it('parses valid signature response', (): void => {
      const command: SignTxCommand = new SignTxCommand({
        path: "m/44'/626'/0'",
        tx: 'test',
      });
      const signature: Uint8Array = new Uint8Array(64).fill(0x77);
      const response: ApduResponse = makeApduResponse(signature, SW_OK);
      const result: CommandResult<
        Uint8Array<ArrayBufferLike>,
        KadenaCommandErrorCode
      > = command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(true);
      if (isSuccessCommandResult(result)) {
        expect(result.data).toEqual(signature);
      }
    });

    it('handles error or invalid signature response length', (): void => {
      const command: SignTxCommand = new SignTxCommand({
        path: "m/44'/626'/0'",
        tx: 'test',
      });
      const res1: CommandResult<Uint8Array, KadenaCommandErrorCode> =
        command.parseResponse(makeApduResponse(new Uint8Array(10), SW_OK));
      expect(isSuccessCommandResult(res1)).toBe(false);

      const res2: CommandResult<Uint8Array, KadenaCommandErrorCode> =
        command.parseResponse(
          makeApduResponse(new Uint8Array(0), SW_USER_REJECTED),
        );
      expect(isSuccessCommandResult(res2)).toBe(false);
    });
  });

  describe('SignTransferTxCommand', (): void => {
    it('creates correct APDU for transfer tx', (): void => {
      const params: TransferTxParams = {
        recipient:
          'k:1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
        amount: '10.5',
        chainId: 0,
        network: 'testnet06',
      };
      const command: SignTransferTxCommand = new SignTransferTxCommand({
        params,
        txType: 0,
      });
      const apdu: Apdu = command.getApdu();

      expect(apdu.cla).toBe(CLA_KADENA);
      expect(apdu.ins).toBe(INS_SIGN_TRANSFER_TX);
      expect(apdu.data.length).toBeGreaterThan(50);
    });

    it('creates APDU with rawChunkPayload if provided', (): void => {
      const chunk: Uint8Array = new Uint8Array([9, 8, 7]);
      const command: SignTransferTxCommand = new SignTransferTxCommand({
        rawChunkPayload: chunk,
        p1: 0x00,
      });
      const apdu: Apdu = command.getApdu();
      expect(apdu.data).toEqual(chunk);
    });

    it('creates empty APDU data if no args given', (): void => {
      const command: SignTransferTxCommand = new SignTransferTxCommand({});
      const apdu: Apdu = command.getApdu();
      expect(apdu.data.length).toBe(0);
    });
  });

  describe('SignTransferTxCommand.parseResponse', (): void => {
    const makeValidResponse = (): ApduResponse => {
      const data: Uint8Array = new Uint8Array(96);
      data.set(new Uint8Array(64).fill(0x33), 0); // signature
      data.set(new Uint8Array(32).fill(0x44), 64); // public key
      return makeApduResponse(data, SW_OK);
    };

    const expectPactCmd = (
      result: CommandResult<BuildTransactionResult, KadenaCommandErrorCode>,
    ): string => {
      expect(isSuccessCommandResult(result)).toBe(true);
      if (!isSuccessCommandResult(result)) {
        throw new Error('expected a success result');
      }
      return result.data.pactPayload.cmd;
    };

    const makeTransferCmd = (): SignTransferTxCommand =>
      new SignTransferTxCommand({
        params: {
          recipient: 'k:1111',
          amount: 10,
          chainId: 0,
          network: 'mainnet01',
          namespace: 'free',
          module: 'coin',
        },
        txType: TransactionType.TRANSFER,
      });

    describe('transfer', (): void => {
      it('builds a namespaced transfer command', (): void => {
        const cmd: SignTransferTxCommand = makeTransferCmd();

        const pactCmd: string = expectPactCmd(
          cmd.parseResponse(makeValidResponse()),
        );

        expect(pactCmd).toContain('free.coin.transfer');
      });
    });

    describe('transfer-create', (): void => {
      it('builds a transfer-create command with the default module', (): void => {
        const cmd: SignTransferTxCommand = new SignTransferTxCommand({
          params: {
            recipient: '2222',
            amount: '20.0',
            chainId: 0,
            network: 'mainnet01',
          },
          txType: TransactionType.TRANSFER_CREATE,
        });

        const pactCmd: string = expectPactCmd(
          cmd.parseResponse(makeValidResponse()),
        );

        expect(pactCmd).toContain('coin.transfer-create');
      });

      it('uses namespace/module and normalizes an integer-string amount to a decimal', (): void => {
        const cmd: SignTransferTxCommand = new SignTransferTxCommand({
          params: {
            recipient: '2222',
            amount: '20',
            chainId: 0,
            network: 'mainnet01',
            namespace: 'ns',
            module: 'mod',
          },
          txType: TransactionType.TRANSFER_CREATE,
        });

        const pactCmd: string = expectPactCmd(
          cmd.parseResponse(makeValidResponse()),
        );

        expect(pactCmd).toContain('ns.mod.transfer-create');
        expect(pactCmd).toContain('20.0');
      });
    });

    describe('transfer-crosschain', (): void => {
      it('builds a transfer-crosschain command with the default module', (): void => {
        const cmd: SignTransferTxCommand = new SignTransferTxCommand({
          params: {
            recipient: 'k:3333',
            amount: 5,
            chainId: 0,
            targetChain: 1,
            network: 'mainnet01',
          },
          txType: TransactionType.TRANSFER_CROSSCHAIN,
        });

        const pactCmd: string = expectPactCmd(
          cmd.parseResponse(makeValidResponse()),
        );

        expect(pactCmd).toContain('coin.transfer-crosschain');
      });

      it('uses namespace/module and keeps a decimal number amount', (): void => {
        const cmd: SignTransferTxCommand = new SignTransferTxCommand({
          params: {
            recipient: 'k:3333',
            amount: 5.5,
            chainId: 0,
            targetChain: 1,
            network: 'mainnet01',
            namespace: 'ns',
            module: 'mod',
          },
          txType: TransactionType.TRANSFER_CROSSCHAIN,
        });

        const pactCmd: string = expectPactCmd(
          cmd.parseResponse(makeValidResponse()),
        );

        expect(pactCmd).toContain('ns.mod.transfer-crosschain');
        expect(pactCmd).toContain('5.5');
      });
    });

    describe('edge cases', (): void => {
      it('succeeds when the command has no params', (): void => {
        const cmd: SignTransferTxCommand = new SignTransferTxCommand({});

        const result: CommandResult<
          BuildTransactionResult,
          KadenaCommandErrorCode
        > = cmd.parseResponse(makeValidResponse());

        expect(isSuccessCommandResult(result)).toBe(true);
      });

      it('fails on a truncated response', (): void => {
        const cmd: SignTransferTxCommand = makeTransferCmd();

        const result: CommandResult<
          BuildTransactionResult,
          KadenaCommandErrorCode
        > = cmd.parseResponse(makeApduResponse(new Uint8Array(50), SW_OK));

        expect(isSuccessCommandResult(result)).toBe(false);
      });

      it('fails on a user-rejected response', (): void => {
        const cmd: SignTransferTxCommand = makeTransferCmd();

        const result: CommandResult<
          BuildTransactionResult,
          KadenaCommandErrorCode
        > = cmd.parseResponse(
          makeApduResponse(new Uint8Array(0), SW_USER_REJECTED),
        );

        expect(isSuccessCommandResult(result)).toBe(false);
      });
    });
  });
});
