import type { HexString } from '@dn-labs/kadena-types/encoding';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import type { IHardwareAccount } from '@dn-labs/wallet-sdk';
import {
  DeviceManagementKit,
  DeviceManagementKitBuilder,
  type DiscoveredDevice,
  type GetAppAndVersionResponse,
} from '@ledgerhq/device-management-kit';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { KadenaLedgerClient } from '../KadenaLedgerClient';
import { LedgerWallet } from '../LedgerWallet';
import type { BuildTransactionResult } from '../types';
import { mockDmkTransportFactory, MockKadenaDevice } from './mock';

describe('End-to-End DMK Integration with LedgerWallet', (): void => {
  let mockDevice: MockKadenaDevice;
  let dmk: DeviceManagementKit;
  let sessionId: string;
  let wallet: LedgerWallet;

  beforeEach(async (): Promise<void> => {
    mockDevice = new MockKadenaDevice();
    dmk = new DeviceManagementKitBuilder()
      .addTransport(mockDmkTransportFactory(mockDevice))
      .build();

    const discovered: DiscoveredDevice = await firstValueFrom(
      dmk.startDiscovering({}),
    );
    sessionId = await dmk.connect({ device: discovered });

    const client: KadenaLedgerClient = new KadenaLedgerClient({
      dmk,
      sessionId,
    });
    wallet = new LedgerWallet(client);
  });

  it('connects, reads version, and derives account', async (): Promise<void> => {
    const version: GetAppAndVersionResponse = await wallet.getVersion();
    expect(version).toMatchObject({ name: 'Kadena', version: '1.2.0' });

    const pubKey: HexString = await wallet.getPublicKey();
    expect(pubKey.length).toBe(64);

    const addressRes: { publicKey: HexString; address: string } =
      await wallet.verifyAddress();
    expect(addressRes.publicKey).toBe(pubKey);
    expect(addressRes.address).toBe(`k:${pubKey}`);
  });

  it('derives account and cryptographically signs transaction and verifies signature', async (): Promise<void> => {
    const account: IHardwareAccount = await wallet.getAccount();
    expect(account.publicKey).toBeDefined();

    const txCode: string = '(coin.transfer "k:sender" "k:receiver" 50.0)';
    const signature: Uint8Array = await account.sign(txCode);
    expect(signature.length).toBe(64);

    const isValid: boolean = wallet.verify(
      txCode,
      signature,
      hexToBin(account.publicKey),
    );
    expect(isValid).toBe(true);
  });

  it('signs 32-byte hash and verifies signature', async (): Promise<void> => {
    const account: IHardwareAccount = await wallet.getAccount();
    const hashBytes: Uint8Array = new Uint8Array(32).fill(0xee);

    const signature: Uint8Array = await wallet.sign(hashBytes, { index: 0 });
    expect(signature.length).toBe(64);

    const isValid: boolean = wallet.verify(
      hashBytes,
      signature,
      hexToBin(account.publicKey),
    );
    expect(isValid).toBe(true);
  });

  it('signs multi-chunk transaction and verifies signature', async (): Promise<void> => {
    const account: IHardwareAccount = await wallet.getAccount();
    const bigTx: string = `(module test GOV (defcap GOV () true) (defun execute () "${'0123456789'.repeat(50)}"))`;

    const signature: Uint8Array = await wallet.sign(bigTx, { index: 0 });
    expect(signature.length).toBe(64);

    const isValid: boolean = wallet.verify(
      bigTx,
      signature,
      hexToBin(account.publicKey),
    );
    expect(isValid).toBe(true);
  });

  it('signs structured transfer and builds valid Pact command', async (): Promise<void> => {
    const res: BuildTransactionResult = await wallet.signTransfer({
      recipient:
        'k:aabbccddeeff00112233445566778899aabbccddeeff00112233445566778899',
      amount: '100.0',
      chainId: 0,
      network: 'mainnet01',
    });

    expect(res.pubkey.length).toBe(64);
    expect(res.signature.length).toBe(128);
    expect(res.pact_command.cmd).toContain('coin.transfer');
    expect(res.pact_command.hash).toBeDefined();
    expect(res.pact_command.sigs[0]?.sig).toBe(res.signature);
  });

  it('handles device disconnection', async (): Promise<void> => {
    await wallet.close();
    await expect(wallet.getVersion()).rejects.toThrow(
      'LedgerWallet has been closed',
    );
  });
});
