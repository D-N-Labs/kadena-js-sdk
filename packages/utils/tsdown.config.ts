import { defineConfig } from 'tsdown';

export default defineConfig([
  {
    entry: {
      crypto: './src/crypto/index.ts',
      bip39: './src/bip39/index.ts',
      keystore: './src/keystore/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    deps: {
      neverBundle: true,
    },
  },
]);
