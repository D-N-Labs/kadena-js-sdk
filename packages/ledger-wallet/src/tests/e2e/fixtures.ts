import { test as speculosTest } from '@dn-labs-dev/speculos/playwright';
import { speculosTransportFactory } from '@ledgerhq/device-transport-kit-speculos';
import { LedgerWallet } from '../../LedgerWallet';

export interface SpeculosAppInfo {
  readonly name: string;
  readonly version: string;
  readonly legacy: boolean;
}

export interface SpeculosPlayWrightOptions {
  wallet: LedgerWallet;
}

export interface SpeculosPlayWrightWorkerOptions {
  speculosApp: SpeculosAppInfo;
}

export const test = speculosTest.extend<
  SpeculosPlayWrightOptions,
  SpeculosPlayWrightWorkerOptions
>({
  speculosApp: [
    async ({ speculos }, use): Promise<void> => {
      const wallet: LedgerWallet = await LedgerWallet.fromTransport(
        speculosTransportFactory(speculos.url, true, speculos.model),
      );
      try {
        const info = await wallet.getVersion();
        await use({
          name: info.name,
          version: info.version,
          legacy: info.version.startsWith('1.'),
        });
      } finally {
        await wallet.close();
      }
    },
    {
      scope: 'worker',
    },
  ],

  wallet: async ({ transportFactory }, use): Promise<void> => {
    const wallet: LedgerWallet =
      await LedgerWallet.fromTransport(transportFactory);
    try {
      await use(wallet);
    } finally {
      await wallet.close();
    }
  },
});
