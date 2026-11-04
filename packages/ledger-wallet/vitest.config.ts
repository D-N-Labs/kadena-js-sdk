import baseConfig from '@dn-labs-dev/vitest-config/lib';
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      // Playwright device specs (pnpm test:e2e) need Speculos.
      exclude: [...configDefaults.exclude, 'src/tests/e2e/**'],
      coverage: {
        exclude: [
          '**/tests/**',
          '**/testing/**',
          '**/integration-tests/**',
          '**/test/**',
          '**/index.ts',
          '**/transports/**',
        ],
      },
    },
  }),
);
