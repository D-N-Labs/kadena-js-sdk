import baseConfig from '@dn-labs-dev/vitest-config/lib';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      coverage: {
        enabled: false,
      },
    },
  }),
);
