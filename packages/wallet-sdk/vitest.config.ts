import libConfig from '@dn-labs-dev/vitest-config/lib';
import { mergeConfig } from 'vitest/config';

export default mergeConfig(libConfig, {
  test: {
    coverage: {
      exclude: ['**/*.constants.ts'],
    },
  },
});
