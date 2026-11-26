import { defineConfig } from 'tsdown';

export default defineConfig([
  {
    entry: {
      index: './.generated/index.ts',
      react: './src/react/index.ts',
      types: './.generated/types.gen.ts',
    },
    tsconfig: './tsconfig.app.json',
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    deps: {
      neverBundle: true,
    },
  },
  {
    entry: {
      vue: './src/vue/index.ts',
    },
    tsconfig: './tsconfig.app.json',
    format: ['esm', 'cjs'],
    dts: false,
    clean: true,
    deps: {
      neverBundle: true,
    },
  },
]);
