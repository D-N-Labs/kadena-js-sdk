import type {
  SpeculosTestOptions,
  SpeculosWorkerOptions,
} from '@dn-labs-dev/speculos/playwright';
import {
  registerSpeculosWorkerHooks,
  speculosProjects,
} from '@dn-labs-dev/speculos/playwright/config';
import '@dn-labs-dev/speculos/register';
import { defineConfig } from '@playwright/test';
import type {
  SpeculosPlayWrightOptions,
  SpeculosPlayWrightWorkerOptions,
} from './src/tests/e2e/fixtures';

/**
 * Speculos device tests driven through screenshots + screen events.
 *
 *   pnpm test:e2e --project apexp            # one device
 *   SPECULOS_DEVICE=nanosp,apexp pnpm test:e2e
 *   SPECULOS_VERSION=legacy-v1.3.4 pnpm test:e2e --project nanox
 *   SPECULOS_URL=http://127.0.0.1:5000 pnpm test:e2e --project apexp   # reuse a running container
 *   SPECULOS_GOLDEN=1 pnpm test:e2e --update-snapshots                 # (re)write golden screens
 *
 * Each project runs in its own worker with its own Speculos container.
 */
registerSpeculosWorkerHooks();

const REPORT_DIR = './test-results/playwright-report';

export default defineConfig<
  SpeculosTestOptions & SpeculosPlayWrightOptions,
  SpeculosWorkerOptions & SpeculosPlayWrightWorkerOptions
>({
  testDir: './src/tests/e2e',
  snapshotPathTemplate: '{testDir}/__screens__/{arg}-{projectName}{ext}',
  fullyParallel: false,
  workers: Number(process.env.PW_WORKERS ?? (process.env.SPECULOS_URL ? 1 : 2)),
  retries: process.env.CI ? 1 : 0,
  timeout: 180_000,
  outputDir: './test-results/playwright',
  reporter: [
    ['list'],
    [
      'html',
      {
        open: process.env.CI ? 'never' : 'on-failure',
        outputFolder: REPORT_DIR,
      },
    ],
  ],
  expect: {
    timeout: 15_000,
    toMatchSnapshot: { maxDiffPixels: 0 },
  },
  projects: speculosProjects(),
});
