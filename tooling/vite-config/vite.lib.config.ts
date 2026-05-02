import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type UserConfig } from 'vite';
import dts from 'unplugin-dts/vite';

export function defineLibConfig(): UserConfig {
  const packageJsonPath: string = resolve(process.cwd(), 'package.json');
  const packageJson: Record<string, any> = JSON.parse(
    readFileSync(packageJsonPath, 'utf-8'),
  );

  return defineConfig({
    publicDir: false,
    plugins: [
      dts({
        include: ['src'],
        exclude: '**/__tests__/**',
        outDirs: ['dist'],
        bundleTypes: true,
      }),
    ],
    build: {
      lib: {
        entry: './src/index.ts',
        name: packageJson.name.replace(/[^a-zA-Z0-9_]/g, ''),
        fileName: (format, entryName) => {
          const base: string = entryName === 'index' ? 'index' : entryName;

          if (format === 'es') {
            return base === 'index' ? 'browser.mjs' : `${base}.browser.mjs`;
          }

          return `${base}.cjs`;
        },
        formats: ['es', 'cjs'],
      },
      emptyOutDir: true,
      sourcemap: false,
    },
  });
}
