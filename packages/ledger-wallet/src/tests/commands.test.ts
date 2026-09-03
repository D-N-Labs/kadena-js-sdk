import {
  type Apdu,
  ApduResponse,
  type CommandResult,
  type GetAppAndVersionResponse,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import { describe, expect, it } from 'vitest';
import {
  GetAppAndVersionCommand,
  GetPublicKeyCommand,
  GetPublicKeyResult,
  PromptPublicKeyCommand,
  SignHashCommand,
  SignTransferTxCommand,
  SignTxCommand,
  TransferTxParams,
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
  describe('GetPublicKeyCommand & PromptPublicKeyCommand', (): void => {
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
      const command: PromptPublicKeyCommand = new PromptPublicKeyCommand({
        path: "m/44'/626'/0'",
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

    it('handles PromptPublicKeyCommand length-prefixed and raw responses', (): void => {
      const command: PromptPublicKeyCommand = new PromptPublicKeyCommand({
        path: "m/44'/626'/0'",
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
      expect(() => {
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
      expect(apdu.p1).toBe(0x80); // single chunk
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

    it('parses valid transfer response and constructs pact command JSON for transfer, transfer-create, and cross-chain', (): void => {
      const sig: Uint8Array = new Uint8Array(64).fill(0x33);
      const pub: Uint8Array = new Uint8Array(32).fill(0x44);
      const data: Uint8Array = new Uint8Array(96);
      data.set(sig, 0);
      data.set(pub, 64);
      const response: ApduResponse = makeApduResponse(data, SW_OK);

      // txType 0 (transfer)
      const cmd0: SignTransferTxCommand = new SignTransferTxCommand({
        params: {
          recipient: 'k:1111',
          amount: 10,
          chainId: 0,
          network: 'mainnet01',
          namespace: 'free',
          module: 'coin',
        },
        txType: 0,
      });
      const res0 = cmd0.parseResponse(response);
      expect(isSuccessCommandResult(res0)).toBe(true);
      if (isSuccessCommandResult(res0)) {
        expect(res0.data.pact_command.cmd).toContain('free.coin.transfer');
      }

      // txType 1 (transfer-create)
      const cmd1: SignTransferTxCommand = new SignTransferTxCommand({
        params: {
          recipient: '2222',
          amount: '20.0',
          chainId: 0,
          network: 'mainnet01',
        },
        txType: 1,
      });
      const res1 = cmd1.parseResponse(response);
      expect(isSuccessCommandResult(res1)).toBe(true);
      if (isSuccessCommandResult(res1)) {
        expect(res1.data.pact_command.cmd).toContain('coin.transfer-create');
      }

      // @todo
      // txType 2 (transfer-crosschain)
      const cmd2: SignTransferTxCommand = new SignTransferTxCommand({
        params: {
          recipient: 'k:3333',
          amount: 5,
          chainId: 0,
          //targetChain: 1,
          network: 'mainnet01',
        },
        txType: 2,
      });
      const res2 = cmd2.parseResponse(response);
      expect(isSuccessCommandResult(res2)).toBe(true);
      if (isSuccessCommandResult(res2)) {
        expect(res2.data.pact_command.cmd).toContain(
          'coin.transfer-crosschain',
        );
      }

      // txType 1 with namespace/module and amount string without dot
      const cmd1Namespace: SignTransferTxCommand = new SignTransferTxCommand({
        params: {
          recipient: '2222',
          amount: '20',
          chainId: 0,
          network: 'mainnet01',
          namespace: 'ns',
          module: 'mod',
        },
        txType: 1,
      });
      const res1Ns = cmd1Namespace.parseResponse(response);
      expect(isSuccessCommandResult(res1Ns)).toBe(true);
      if (isSuccessCommandResult(res1Ns)) {
        expect(res1Ns.data.pact_command.cmd).toContain(
          'ns.mod.transfer-create',
        );
        expect(res1Ns.data.pact_command.cmd).toContain('20.0');
      }

      // txType 2 with namespace/module and decimal number amount
      const cmd2Namespace: SignTransferTxCommand = new SignTransferTxCommand({
        params: {
          recipient: 'k:3333',
          amount: 5.5,
          chainId: 0,
          network: 'mainnet01',
          namespace: 'ns',
          module: 'mod',
        },
        txType: 2,
      });
      const res2Ns = cmd2Namespace.parseResponse(response);
      expect(isSuccessCommandResult(res2Ns)).toBe(true);
      if (isSuccessCommandResult(res2Ns)) {
        expect(res2Ns.data.pact_command.cmd).toContain(
          'ns.mod.transfer-crosschain',
        );
        expect(res2Ns.data.pact_command.cmd).toContain('5.5');
      }

      // without params in command
      const cmdNoParams: SignTransferTxCommand = new SignTransferTxCommand({});
      const resNoParams = cmdNoParams.parseResponse(response);
      expect(isSuccessCommandResult(resNoParams)).toBe(true);

      // truncated response
      const resTruncated = cmd0.parseResponse(
        makeApduResponse(new Uint8Array(50), SW_OK),
      );
      expect(isSuccessCommandResult(resTruncated)).toBe(false);

      // error response
      const resError = cmd0.parseResponse(
        makeApduResponse(new Uint8Array(0), SW_USER_REJECTED),
      );
      expect(isSuccessCommandResult(resError)).toBe(false);
    });
  });

  describe('GetAppAndVersionCommand', (): void => {
    it('creates correct APDU for BOLOS get app & version', (): void => {
      const command: GetAppAndVersionCommand = new GetAppAndVersionCommand();
      const apdu: Apdu = command.getApdu();
      expect(apdu.cla).toBe(0xb0);
      expect(apdu.ins).toBe(0x01);
      expect(apdu.p1).toBe(0x00);
      expect(apdu.p2).toBe(0x00);
    });

    it('parses standard BOLOS response format without flags', (): void => {
      const command: GetAppAndVersionCommand = new GetAppAndVersionCommand();
      const nameBytes: Uint8Array = new TextEncoder().encode('Kadena');
      const versionBytes: Uint8Array = new TextEncoder().encode('1.2.0');

      const data: Uint8Array = new Uint8Array(
        1 + 1 + nameBytes.length + 1 + versionBytes.length,
      );
      data[0] = 0x01; // format
      data[1] = nameBytes.length;
      data.set(nameBytes, 2);
      data[2 + nameBytes.length] = versionBytes.length;
      data.set(versionBytes, 3 + nameBytes.length);

      const response: ApduResponse = makeApduResponse(data, SW_OK);
      const result: CommandResult<
        GetAppAndVersionResponse,
        KadenaCommandErrorCode
      > = command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(true);
      if (isSuccessCommandResult(result)) {
        expect(result.data.name).toBe('Kadena');
        expect(result.data.version).toBe('1.2.0');
        expect(result.data.flags).toBeUndefined();
      }
    });

    it('parses standard BOLOS response format with flags', (): void => {
      const command: GetAppAndVersionCommand = new GetAppAndVersionCommand();
      const nameBytes: Uint8Array = new TextEncoder().encode('Kadena');
      const versionBytes: Uint8Array = new TextEncoder().encode('1.2.0');
      const flagBytes: Uint8Array = new Uint8Array([0x01, 0x02]);

      const data: Uint8Array = new Uint8Array(
        1 + 1 + nameBytes.length + 1 + versionBytes.length + 1 + flagBytes.length,
      );
      data[0] = 0x01; // format
      data[1] = nameBytes.length;
      data.set(nameBytes, 2);
      data[2 + nameBytes.length] = versionBytes.length;
      data.set(versionBytes, 3 + nameBytes.length);
      const flagOffset: number = 3 + nameBytes.length + versionBytes.length;
      data[flagOffset] = flagBytes.length;
      data.set(flagBytes, flagOffset + 1);

      const response: ApduResponse = makeApduResponse(data, SW_OK);
      const result: CommandResult<
        GetAppAndVersionResponse,
        KadenaCommandErrorCode
      > = command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(true);
      if (isSuccessCommandResult(result)) {
        expect(result.data.name).toBe('Kadena');
        expect(result.data.version).toBe('1.2.0');
        expect(result.data.flags).toEqual(flagBytes);
      }
    });

    it('returns error result if format byte is not 1', (): void => {
      const command: GetAppAndVersionCommand = new GetAppAndVersionCommand();
      const data: Uint8Array = new Uint8Array([0x02, 0x04, 0x54, 0x65, 0x73, 0x74]);

      const response: ApduResponse = makeApduResponse(data, SW_OK);
      const result: CommandResult<
        GetAppAndVersionResponse,
        KadenaCommandErrorCode
      > = command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(false);
      if (!isSuccessCommandResult(result)) {
        expect(result.error).toBeInstanceOf(KadenaCommandError);
      }
    });

    it('returns unified KadenaCommandError on device error', (): void => {
      const command: GetAppAndVersionCommand = new GetAppAndVersionCommand();
      const response: ApduResponse = makeApduResponse(
        new Uint8Array(0),
        SW_DEVICE_LOCKED,
      );
      const result: CommandResult<
        GetAppAndVersionResponse,
        KadenaCommandErrorCode
      > = command.parseResponse(response);

      expect(isSuccessCommandResult(result)).toBe(false);
      if (!isSuccessCommandResult(result)) {
        expect(result.error).toBeInstanceOf(KadenaCommandError);
        expect((result.error as KadenaCommandError).errorCode).toBe('5515');
      }
    });
  });
});
