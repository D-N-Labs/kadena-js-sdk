import baseConfig from '@dn-labs-dev/vitest-config/lib';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      // Test tooling: the container, device driver and Playwright fixtures need a running
      // Speculos and are exercised by the ledger-wallet e2e suite, not held to the 90% gate.
      coverage: { enabled: false },
    },
  }),
);
