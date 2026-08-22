import { defineConfig } from 'tsdown';

export default defineConfig([
  {
    entry: {
      index: './.generated/index.ts',
      react: './src/react/index.ts',
      types: './.generated/types.gen.ts',
    },
    format: ['esm', 'cjs'],
    dts: {
      tsconfig: './tsconfig.app.json',
    },
    clean: true,
    deps: {
      neverBundle: true,
    },
  },
  {
    entry: {
      vue: './src/vue/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: {
      tsconfig: './tsconfig.app.json',
    },
    clean: true,
    deps: {
      neverBundle: true,
    },
  },
]);
