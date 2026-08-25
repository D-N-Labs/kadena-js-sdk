import { defineConfig } from 'tsdown';

export default defineConfig([
  {
    entry: {
      crypto: './src/crypto/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    deps: {
      neverBundle: true,
    },
  },
]);
