import type {
  DeviceModelId,
  TransportFactory,
} from '@ledgerhq/device-management-kit';
import { speculosTransportFactory } from '@ledgerhq/device-transport-kit-speculos';
import { test as base, type Page } from '@playwright/test';
import path from 'node:path';
import process from 'node:process';
import { SpeculosDevice } from '../device/SpeculosDevice';
import {
  parseSpeculosDeviceModel,
  SpeculosContainer,
  startSpeculosDeviceRejecter,
  type AutoApproverHandle,
  type StartedSpeculosContainer,
} from '../index';
import { ScreenRecorder } from './ScreenRecorder';

export interface SpeculosConnection {
  readonly url: string;
  readonly model: DeviceModelId;
  /** `undefined` when attached to an externally started Speculos (`SPECULOS_URL`). */
  readonly container: StartedSpeculosContainer | undefined;
  /**
   * Whether blind signing is known to be enabled. Always true for containers started here; an
   * attached Speculos must have it enabled by hand and be marked with `SPECULOS_BLIND_SIGNING=1`.
   */
  readonly blindSigning: boolean;
}

export interface SpeculosWorkerOptions {
  /** Device model / image suffix: nanosp, nanox, stax, flex, apexp. Usually set per project. */
  readonly speculosModel: string;
  /** Image tag prefix, e.g. `v2.0.0` or `legacy-v1.3.4`. */
  readonly speculosVersion: string;
  /** Attach to an already running Speculos instead of starting a container. */
  readonly speculosUrl: string | undefined;
}

export interface SpeculosTestOptions {
  /** Compare captured screens against golden PNGs (`SPECULOS_GOLDEN=1`). */
  readonly goldenScreens: boolean;
  /** Attach hitbox-annotated screenshots (`SPECULOS_ANNOTATE=0` to disable). */
  readonly annotateScreens: boolean;
}

export interface SpeculosWorkerFixtures extends SpeculosWorkerOptions {
  speculos: SpeculosConnection;
  annotationPage: Page;
}

export interface SpeculosTestFixtures extends SpeculosTestOptions {
  device: SpeculosDevice;
  transportFactory: TransportFactory;
}

const HOME_TEXT: RegExp = /ready|quit app/i;
const BUSY_TEXT: RegExp =
  /address verified|cancelled|transaction signed|transaction rejected|hold to sign|review|verify/i;

async function isHome(device: SpeculosDevice): Promise<boolean> {
  const texts: readonly string[] = await device.texts();
  return (
    texts.some((t: string): boolean => HOME_TEXT.test(t)) &&
    !texts.some((t: string): boolean => BUSY_TEXT.test(t))
  );
}

/** Rejects whatever is pending on the device until it is back on its home screen. */
export async function recoverToHome(
  device: SpeculosDevice,
  timeoutMs: number = 15_000,
): Promise<void> {
  if (await isHome(device)) {
    return;
  }
  const rejecter: AutoApproverHandle = startSpeculosDeviceRejecter(
    device.url,
    device.model,
  );
  try {
    const deadline: number = Date.now() + timeoutMs;
    while (Date.now() < deadline && !(await isHome(device))) {
      await new Promise((resolve): void => {
        setTimeout(resolve, 100);
      });
    }
  } finally {
    rejecter.stop();
  }
}

export const test = base.extend<SpeculosTestFixtures, SpeculosWorkerFixtures>({
  speculosModel: [
    process.env.SPECULOS_DEVICE?.split(',')[0] ?? 'nanosp',
    { option: true, scope: 'worker' },
  ],
  speculosVersion: [
    process.env.SPECULOS_VERSION ?? 'v2.0.0',
    { option: true, scope: 'worker' },
  ],
  speculosUrl: [process.env.SPECULOS_URL, { option: true, scope: 'worker' }],
  goldenScreens: [process.env.SPECULOS_GOLDEN === '1', { option: true }],
  annotateScreens: [process.env.SPECULOS_ANNOTATE !== '0', { option: true }],

  speculos: [
    async (
      { speculosModel, speculosVersion, speculosUrl },
      use,
    ): Promise<void> => {
      const model: DeviceModelId | undefined =
        parseSpeculosDeviceModel(speculosModel);
      if (!model) {
        throw new Error(`Unknown Speculos model "${speculosModel}"`);
      }
      if (speculosUrl) {
        await use({
          url: speculosUrl.replace(/\/$/, ''),
          model,
          container: undefined,
          blindSigning: process.env.SPECULOS_BLIND_SIGNING === '1',
        });
        return;
      }
      // Local override: run a locally built ELF on another Speculos image, e.g. the native arm64
      // upstream one: SPECULOS_IMAGE=ghcr.io/ledgerhq/speculos:latest SPECULOS_PLATFORM=linux/arm64
      // SPECULOS_APP_ELF=/path/kadena-{model}.elf ({model} = project name).
      const elfTemplate: string | undefined = process.env.SPECULOS_APP_ELF;
      const container: StartedSpeculosContainer = await new SpeculosContainer({
        modelId: model,
        version: speculosVersion,
        display: 'headless',
        enableBlindSigning: true,
        image: process.env.SPECULOS_IMAGE,
        platform: process.env.SPECULOS_PLATFORM,
        appElfHostPath: elfTemplate
          ? path.resolve(elfTemplate.replaceAll('{model}', speculosModel))
          : undefined,
      }).start();
      try {
        await use({ url: container.url, model, container, blindSigning: true });
      } finally {
        await container.stop();
      }
    },
    {
      scope: 'worker',
      timeout: 180_000,
    },
  ],

  annotationPage: [
    async ({ browser }, use): Promise<void> => {
      const page: Page = await browser.newPage();
      await use(page);
      await page.close();
    },
    {
      scope: 'worker',
    },
  ],

  device: async (
    { speculos, annotationPage, goldenScreens, annotateScreens },
    use,
    testInfo,
  ): Promise<void> => {
    const device: SpeculosDevice = new SpeculosDevice({
      url: speculos.url,
      model: speculos.model,
    });
    const recorder: ScreenRecorder = new ScreenRecorder(
      testInfo,
      annotationPage,
      device,
      {
        golden: goldenScreens,
        annotate: annotateScreens,
      },
    );
    device.setObserver(recorder);
    await recoverToHome(device);
    try {
      await use(device);
    } finally {
      if (testInfo.status !== testInfo.expectedStatus) {
        // Golden comparison is never applied to the failure screen.
        device.setObserver(
          new ScreenRecorder(testInfo, annotationPage, device, {
            golden: false,
            annotate: true,
          }),
        );
        await device.capture('failure').catch((): undefined => undefined);
      }
      await recorder.finish();
      device.setObserver(undefined);
      await recoverToHome(device);
    }
  },

  // Depends on `device` so the screen is recovered before the transport is opened.
  transportFactory: async (
    { speculos, device: _device },
    use,
  ): Promise<void> => {
    await use(speculosTransportFactory(speculos.url, true, speculos.model));
  },
});

export { expect } from '@playwright/test';
