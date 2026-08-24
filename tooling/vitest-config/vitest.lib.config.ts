import { mergeConfig } from 'vitest/config';
import baseConfig from './vitest.base.config.ts';

export default mergeConfig(baseConfig, {
  test: {
    coverage: {
      include: ['src/**'],
      exclude: ['**/tests/**', '**/integration-tests/**', '**/test/**'],
      enabled: true,
      provider: 'v8',
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 90,
        statements: 90,
        autoUpdate: false,
      },
    },
  },
});
