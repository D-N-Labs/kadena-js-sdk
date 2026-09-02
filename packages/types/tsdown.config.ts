import { defineConfig } from 'tsdown';

export default defineConfig([
  {
    entry: {
      encoding: './src/encoding/index.ts',
      signing: './src/signing/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    deps: {
      neverBundle: true,
    },
  },
]);
