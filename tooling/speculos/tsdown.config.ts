import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    index: './src/index.ts',
    playwright: './src/playwright/index.ts',
    'playwright-config': './src/playwright/config.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
  deps: {
    neverBundle: true,
  },
});
