import { DeviceModelId } from '@ledgerhq/device-management-kit';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import {
  ALL_SPECULOS_MODELS,
  DEFAULT_SPECULOS_IMAGE_REPO,
  DEFAULT_SPECULOS_VERSION,
  driveSpeculosScreenStep,
  enableSpeculosBlindSigning,
  enableSpeculosExpertMode,
  getEventHitboxCenter,
  getTouchFooterY,
  isBlindSigningDisabledScreen,
  isTouchDeviceModel,
  normalizeSpeculosVersion,
  parseSpeculosDeviceModel,
  resolveSpeculosImage,
  SpeculosContainer,
  type SpeculosScreenEvent,
} from '..';

interface RecordedAction {
  readonly path: string;
  readonly body: Record<string, unknown>;
}

async function withFakeSpeculosServer(
  handler: (
    action: RecordedAction | undefined,
  ) => readonly SpeculosScreenEvent[],
  run: (baseUrl: string, actions: readonly RecordedAction[]) => Promise<void>,
  screenshot?: () => Uint8Array | undefined,
): Promise<void> {
  const actions: RecordedAction[] = [];
  let currentEvents: readonly SpeculosScreenEvent[] = handler(undefined);

  const server: Server = createServer(
    (req: IncomingMessage, res: ServerResponse): void => {
      const url: string = req.url ?? '/';
      if (req.method === 'GET' && url.startsWith('/screenshot')) {
        const png: Uint8Array | undefined = screenshot?.();
        if (!png) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end(Buffer.from(png));
        return;
      }
      if (req.method === 'GET' && url.startsWith('/events')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ events: currentEvents }));
        return;
      }

      if (req.method === 'POST') {
        let rawBody: string = '';
        req.on('data', (chunk: Buffer): void => {
          rawBody += chunk.toString('utf8');
        });
        req.on('end', (): void => {
          const parsed: Record<string, unknown> = rawBody
            ? (JSON.parse(rawBody) as Record<string, unknown>)
            : {};
          const action: RecordedAction = { path: url, body: parsed };
          actions.push(action);
          currentEvents = handler(action);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({}));
        });
        return;
      }

      res.writeHead(404);
      res.end();
    },
  );

  await new Promise<void>((resolve): void => {
    server.listen(0, '127.0.0.1', (): void => resolve());
  });

  const address = server.address() as AddressInfo;
  const baseUrl: string = `http://127.0.0.1:${address.port}`;

  try {
    await run(baseUrl, actions);
  } finally {
    await new Promise<void>((resolve, reject): void => {
      server.close((err?: Error): void => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }
}

describe('SpeculosContainer configuration and helpers', (): void => {
  it('resolves container image per device and normalizes leading v prefix on version strings', (): void => {
    const prevImage: string | undefined = process.env.SPECULOS_IMAGE;
    const prevRepo: string | undefined = process.env.SPECULOS_IMAGE_REPO;
    const prevVersion: string | undefined = process.env.SPECULOS_VERSION;

    try {
      delete process.env.SPECULOS_IMAGE;
      delete process.env.SPECULOS_IMAGE_REPO;
      delete process.env.SPECULOS_VERSION;

      for (const model of ALL_SPECULOS_MODELS) {
        expect(resolveSpeculosImage({ model })).toBe(
          `${DEFAULT_SPECULOS_IMAGE_REPO}:${DEFAULT_SPECULOS_VERSION}-${model.toLocaleLowerCase()}`,
        );
      }

      expect(normalizeSpeculosVersion('2.0.0')).toBe('v2.0.0');
      expect(normalizeSpeculosVersion('v2.0.0')).toBe('v2.0.0');
      expect(normalizeSpeculosVersion('V2.0.0')).toBe('v2.0.0');
      expect(normalizeSpeculosVersion('legacy-1.3.4')).toBe('legacy-v1.3.4');
      expect(normalizeSpeculosVersion('legacy-v1.3.4')).toBe('legacy-v1.3.4');
      expect(normalizeSpeculosVersion('LEGACY-V1.3.4')).toBe('legacy-v1.3.4');

      expect(
        resolveSpeculosImage({
          model: DeviceModelId.NANO_SP,
          version: 'legacy-v1.3.4',
        }),
      ).toBe('ghcr.io/d-n-labs/kadena-speculos:legacy-v1.3.4-nanosp');

      const withoutPrefix: string = resolveSpeculosImage({
        model: DeviceModelId.STAX,
        version: '2.0.0',
      });
      const withPrefix: string = resolveSpeculosImage({
        model: DeviceModelId.STAX,
        version: 'v2.0.0',
      });

      expect(withoutPrefix).toBe(
        'ghcr.io/d-n-labs/kadena-speculos:v2.0.0-stax',
      );
      expect(withPrefix).toBe(withoutPrefix);

      process.env.SPECULOS_VERSION = '2.0.0';
      expect(resolveSpeculosImage({ model: DeviceModelId.FLEX })).toBe(
        'ghcr.io/d-n-labs/kadena-speculos:v2.0.0-flex',
      );
    } finally {
      if (prevImage !== undefined) {
        process.env.SPECULOS_IMAGE = prevImage;
      } else {
        delete process.env.SPECULOS_IMAGE;
      }
      if (prevRepo !== undefined) {
        process.env.SPECULOS_IMAGE_REPO = prevRepo;
      } else {
        delete process.env.SPECULOS_IMAGE_REPO;
      }
      if (prevVersion !== undefined) {
        process.env.SPECULOS_VERSION = prevVersion;
      } else {
        delete process.env.SPECULOS_VERSION;
      }
    }
  });

  it('maps all device models to DMK DeviceModelId, touch classification, and transport factory', (): void => {
    expect(isTouchDeviceModel(DeviceModelId.NANO_S)).toBe(false);
    expect(isTouchDeviceModel(DeviceModelId.NANO_SP)).toBe(false);
    expect(isTouchDeviceModel(DeviceModelId.NANO_X)).toBe(false);
    expect(isTouchDeviceModel(DeviceModelId.STAX)).toBe(true);
    expect(isTouchDeviceModel(DeviceModelId.FLEX)).toBe(true);
    expect(isTouchDeviceModel(DeviceModelId.APEX)).toBe(true);

    expect(parseSpeculosDeviceModel('nanosp')).toBe(DeviceModelId.NANO_SP);

    const container = new SpeculosContainer({ modelId: DeviceModelId.FLEX });
    expect(container.getModel()).toBe(DeviceModelId.FLEX);
    expect(container.getImage()).toContain('-flex');
    expect(typeof container.getTransportFactory()).toBe('function');
  });

  it('verifies screen transitions and uses reported event coordinates in enableSpeculosExpertMode on touch devices', async (): Promise<void> => {
    let screen: 'home' | 'settings' = 'home';

    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/finger') {
          const x: number = Number(action.body.x);
          const y: number = Number(action.body.y);
          if (screen === 'home' && x > 400 && y < 60) {
            screen = 'settings';
          } else if (screen === 'settings' && x < 80 && y < 70) {
            screen = 'home';
          }
        }

        if (screen === 'home') {
          return [
            {
              text: 'Kadena',
              x: 174,
              y: 234,
              w: 132,
              h: 44,
            },
            {
              text: 'Quit app',
              x: 183,
              y: 534,
              w: 114,
              h: 36,
            },
          ];
        }

        return [
          {
            text: 'Kadena',
            x: 188,
            y: 30,
            w: 103,
            h: 36,
          },
          {
            text: 'Expert mode',
            x: 32,
            y: 300,
            w: 173,
            h: 36,
          },
        ];
      },
      async (
        baseUrl: string,
        actions: readonly RecordedAction[],
      ): Promise<void> => {
        await enableSpeculosExpertMode(baseUrl, DeviceModelId.FLEX, 2_000);

        expect(actions).toHaveLength(3);
        expect(actions[0]?.path).toBe('/finger');
        // Tapped Expert mode row switch at right control column and reported event center Y: x = round(479 * 0.875) = 419, y = 300 + 36/2 = 318
        expect(actions[1]).toMatchObject({
          path: '/finger',
          body: { x: 419, y: 318 },
        });
        // Tapped back button at header height: x = 32 + 10 = 42, y = 30 + 36/2 = 48
        expect(actions[2]).toMatchObject({
          path: '/finger',
          body: { x: 42, y: 48 },
        });
      },
    );
  });

  it('verifies screen transitions in enableSpeculosExpertMode on button devices', async (): Promise<void> => {
    type ButtonScreen =
      | 'home'
      | 'app_settings'
      | 'blind_signing'
      | 'expert_disabled'
      | 'expert_enabled'
      | 'back';
    let state: ButtonScreen = 'home';

    const transitions = {
      '/button/right': {
        home: 'app_settings',
        blind_signing: 'expert_disabled',
        expert_enabled: 'back',
      },
      '/button/both': {
        app_settings: 'blind_signing',
        expert_disabled: 'expert_enabled',
        back: 'app_settings',
      },
      '/button/left': {
        app_settings: 'home',
      },
    } as const;

    type TransitionPath = keyof typeof transitions;

    const screens: Record<ButtonScreen, readonly SpeculosScreenEvent[]> = {
      home: [{ text: 'Kadena' }, { text: 'app is ready' }],
      app_settings: [{ text: 'App settings' }],
      blind_signing: [{ text: 'Blind signing' }, { text: 'Disabled' }],
      expert_disabled: [{ text: 'Expert mode' }, { text: 'Disabled' }],
      expert_enabled: [{ text: 'Expert mode' }, { text: 'Enabled' }],
      back: [{ text: 'Back' }],
    };

    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path && action.path in transitions) {
          const path = action.path as TransitionPath;
          state =
            transitions[path][
              state as keyof (typeof transitions)[typeof path]
            ] ?? state;
        }
        return screens[state];
      },
      async (
        baseUrl: string,
        actions: readonly RecordedAction[],
      ): Promise<void> => {
        await enableSpeculosExpertMode(baseUrl, DeviceModelId.NANO_SP, 2_000);
        expect(state).toBe('home');
        expect(
          actions.map((action: RecordedAction): string => action.path),
        ).toEqual([
          '/button/right',
          '/button/both',
          '/button/right',
          '/button/both',
          '/button/right',
          '/button/both',
          '/button/left',
        ]);
      },
    );
  });

  it('shares a single screen interaction driver using event hitboxes for approval and rejection', async (): Promise<void> => {
    expect(
      getEventHitboxCenter({
        text: 'Confirm',
        x: 100,
        y: 400,
        w: 80,
        h: 40,
      }),
    ).toEqual({
      x: 140,
      y: 420,
    });

    await withFakeSpeculosServer(
      (): readonly SpeculosScreenEvent[] => [],
      async (
        baseUrl: string,
        actions: readonly RecordedAction[],
      ): Promise<void> => {
        await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.FLEX,
          [
            {
              text: 'Confirm',
              x: 100,
              y: 400,
              w: 80,
              h: 40,
            },
          ],
          'approve',
        );
        expect(actions[0]).toMatchObject({
          path: '/finger',
          body: {
            x: 140,
            y: 420,
          },
        });

        await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.FLEX,
          [
            {
              text: 'Continue anyway',
              x: 120,
              y: 534,
              w: 416,
              h: 36,
            },
          ],
          'approve',
        );
        expect(actions[1]).toMatchObject({
          path: '/finger',
          body: {
            x: 328,
            y: 552,
          },
        });

        await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.FLEX,
          [
            {
              text: 'Yes, reject',
              x: 120,
              y: 500,
              w: 100,
              h: 36,
            },
          ],
          'reject',
        );
        expect(actions[2]).toMatchObject({
          path: '/finger',
          body: {
            x: 170,
            y: 518,
          },
        });

        const approveSettleMs: number = await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.NANO_SP,
          [
            {
              text: 'Approve',
            },
          ],
          'approve',
        );
        expect(actions[3]?.path).toBe('/button/both');
        expect(approveSettleMs).toBe(300);

        const blindAheadSettleMs: number = await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.NANO_SP,
          [
            {
              text: 'Blind signing ahead',
            },
          ],
          'approve',
        );
        expect(actions[4]?.path).toBe('/button/both');
        expect(blindAheadSettleMs).toBe(150);

        const rejectSettleMs: number = await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.NANO_SP,
          [
            {
              text: 'Reject',
            },
          ],
          'reject',
        );
        expect(actions[5]?.path).toBe('/button/both');
        expect(rejectSettleMs).toBe(300);

        const settingsRecoverySettleMs: number = await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.NANO_X,
          [
            {
              text: 'App settings',
            },
          ],
          'approve',
        );
        expect(actions[6]?.path).toBe('/button/left');
        expect(settingsRecoverySettleMs).toBe(150);

        const partialHomeSettleMs: number = await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.NANO_X,
          [
            {
              text: 'Quit',
            },
          ],
          'approve',
        );
        expect(actions).toHaveLength(7);
        expect(partialHomeSettleMs).toBe(0);
      },
    );
  });

  it('verifies screen transitions in enableSpeculosBlindSigning on button and touch devices', async (): Promise<void> => {
    let buttonState:
      'home' | 'app_settings' | 'blind_disabled' | 'blind_enabled' | 'back' =
      'home';

    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/button/right') {
          if (buttonState === 'home') buttonState = 'app_settings';
          else if (buttonState === 'blind_enabled') buttonState = 'back';
        } else if (action?.path === '/button/both') {
          if (buttonState === 'app_settings') buttonState = 'blind_disabled';
          else if (buttonState === 'blind_disabled')
            buttonState = 'blind_enabled';
          else if (buttonState === 'back') buttonState = 'app_settings';
        } else if (action?.path === '/button/left') {
          if (buttonState === 'app_settings') buttonState = 'home';
        }

        switch (buttonState) {
          case 'home':
            return [
              {
                text: 'Kadena',
              },
              {
                text: 'app is ready',
              },
            ];
          case 'app_settings':
            return [
              {
                text: 'App settings',
              },
            ];
          case 'blind_disabled':
            return [
              {
                text: 'Blind signing',
              },
              {
                text: 'Disabled',
              },
            ];
          case 'blind_enabled':
            return [
              {
                text: 'Blind signing',
              },
              {
                text: 'Enabled',
              },
            ];
          case 'back':
            return [
              {
                text: 'Back',
              },
            ];
        }
      },
      async (baseUrl: string): Promise<void> => {
        await enableSpeculosBlindSigning(baseUrl, DeviceModelId.NANO_SP, 2_000);
        expect(buttonState).toBe('home');
      },
    );

    let touchScreen: 'home' | 'settings' = 'home';
    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/finger') {
          const x = Number(action.body.x);
          const y = Number(action.body.y);
          if (touchScreen === 'home' && x > 400 && y < 60) {
            touchScreen = 'settings';
          } else if (touchScreen === 'settings' && x < 80 && y < 70) {
            touchScreen = 'home';
          }
        }

        if (touchScreen === 'home') {
          return [
            {
              text: 'Kadena',
              x: 174,
              y: 234,
              w: 132,
              h: 44,
            },
            {
              text: 'Quit app',
              x: 183,
              y: 534,
              w: 114,
              h: 36,
            },
          ];
        }

        return [
          {
            text: 'Kadena',
            x: 188,
            y: 30,
            w: 103,
            h: 36,
          },
          {
            text: 'Blind signing',
            x: 32,
            y: 124,
            w: 174,
            h: 36,
          },
        ];
      },
      async (
        baseUrl: string,
        actions: readonly RecordedAction[],
      ): Promise<void> => {
        await enableSpeculosBlindSigning(baseUrl, DeviceModelId.FLEX, 2_000);
        expect(actions).toHaveLength(3);
      },
    );
  });

  it('supports legacy v1.3.x settings menus without a separate Blind signing item on button and touch devices', async (): Promise<void> => {
    type LegacyButtonScreen =
      'home' | 'expert_disabled' | 'expert_enabled' | 'version' | 'quit';
    let legacyButtonState: LegacyButtonScreen = 'home';
    let expertEnabled: boolean = false;

    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/button/right') {
          if (legacyButtonState === 'home') {
            legacyButtonState = expertEnabled
              ? 'expert_enabled'
              : 'expert_disabled';
          } else if (
            legacyButtonState === 'expert_disabled' ||
            legacyButtonState === 'expert_enabled'
          ) {
            legacyButtonState = 'version';
          } else if (legacyButtonState === 'version') {
            legacyButtonState = 'quit';
          }
        } else if (action?.path === '/button/left') {
          if (legacyButtonState === 'quit') {
            legacyButtonState = 'version';
          } else if (legacyButtonState === 'version') {
            legacyButtonState = expertEnabled
              ? 'expert_enabled'
              : 'expert_disabled';
          } else if (
            legacyButtonState === 'expert_disabled' ||
            legacyButtonState === 'expert_enabled'
          ) {
            legacyButtonState = 'home';
          }
        } else if (
          action?.path === '/button/both' &&
          legacyButtonState === 'expert_disabled'
        ) {
          expertEnabled = true;
          legacyButtonState = 'expert_enabled';
        }

        switch (legacyButtonState) {
          case 'home':
            return [{ text: 'Kadena' }, { text: 'app is ready' }];
          case 'expert_disabled':
            return [{ text: 'Expert mode' }, { text: 'Disabled' }];
          case 'expert_enabled':
            return [{ text: 'Expert mode' }, { text: 'Enabled' }];
          case 'version':
            return [{ text: 'Version' }, { text: '1.3.4' }];
          case 'quit':
            return [{ text: 'Quit' }];
        }
      },
      async (
        baseUrl: string,
        actions: readonly RecordedAction[],
      ): Promise<void> => {
        await enableSpeculosExpertMode(baseUrl, DeviceModelId.NANO_SP, 2_000);
        expect(expertEnabled).toBe(true);
        expect(legacyButtonState).toBe('home');
        expect(
          actions.map((action: RecordedAction): string => action.path),
        ).toEqual(['/button/right', '/button/both', '/button/left']);

        await enableSpeculosBlindSigning(baseUrl, DeviceModelId.NANO_SP, 2_000);
        expect(expertEnabled).toBe(true);
        expect(legacyButtonState).toBe('home');
      },
    );

    type LegacyMinimalScreen = 'home' | 'version' | 'quit';
    let minimalButtonState: LegacyMinimalScreen = 'home';

    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/button/right') {
          if (minimalButtonState === 'home') {
            minimalButtonState = 'version';
          } else if (minimalButtonState === 'version') {
            minimalButtonState = 'quit';
          }
        } else if (action?.path === '/button/left') {
          if (minimalButtonState === 'quit') {
            minimalButtonState = 'version';
          } else if (minimalButtonState === 'version') {
            minimalButtonState = 'home';
          }
        }

        switch (minimalButtonState) {
          case 'home':
            return [{ text: 'Kadena' }, { text: 'Ready' }];
          case 'version':
            return [{ text: 'Version' }, { text: '1.3.4' }];
          case 'quit':
            return [{ text: 'Quit' }];
        }
      },
      async (
        baseUrl: string,
        actions: readonly RecordedAction[],
      ): Promise<void> => {
        await enableSpeculosExpertMode(baseUrl, DeviceModelId.NANO_X, 2_000);
        expect(minimalButtonState).toBe('home');
        expect(
          actions.map((action: RecordedAction): string => action.path),
        ).toEqual([
          '/button/right',
          '/button/right',
          '/button/left',
          '/button/left',
        ]);

        await enableSpeculosBlindSigning(baseUrl, DeviceModelId.NANO_X, 2_000);
        expect(minimalButtonState).toBe('home');
      },
    );

    let legacyTouchScreen: 'home' | 'settings' = 'home';
    let legacyTouchSwitchTaps: number = 0;

    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/finger') {
          const x: number = Number(action.body.x);
          const y: number = Number(action.body.y);
          if (legacyTouchScreen === 'home' && x > 340 && y < 60) {
            legacyTouchScreen = 'settings';
          } else if (legacyTouchScreen === 'settings' && x < 80 && y < 70) {
            legacyTouchScreen = 'home';
          } else if (legacyTouchScreen === 'settings' && x > 300 && y > 200) {
            legacyTouchSwitchTaps += 1;
          }
        }

        if (legacyTouchScreen === 'home') {
          return [
            { text: 'Kadena', x: 134, y: 234, w: 132, h: 44 },
            { text: 'Quit app', x: 143, y: 534, w: 114, h: 36 },
          ];
        }

        return [
          { text: 'Kadena', x: 148, y: 30, w: 103, h: 36 },
          { text: 'Expert mode', x: 24, y: 300, w: 173, h: 36 },
        ];
      },
      async (baseUrl: string): Promise<void> => {
        await enableSpeculosExpertMode(baseUrl, DeviceModelId.STAX, 2_000);
        expect(legacyTouchScreen).toBe('home');
        expect(legacyTouchSwitchTaps).toBe(1);

        await enableSpeculosBlindSigning(baseUrl, DeviceModelId.STAX, 2_000);
        expect(legacyTouchScreen).toBe('home');
        expect(legacyTouchSwitchTaps).toBe(1);

        await enableSpeculosBlindSigning(baseUrl, DeviceModelId.STAX, 2_000, {
          fallbackToExpertMode: true,
        });
        expect(legacyTouchScreen).toBe('home');
        expect(legacyTouchSwitchTaps).toBe(2);
      },
    );

    let apexTouchScreen: 'home' | 'settings' = 'home';
    let apexBlindSwitchTapped: boolean = false;

    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/finger') {
          const x: number = Number(action.body.x);
          const y: number = Number(action.body.y);
          if (apexTouchScreen === 'home' && x > 240 && y < 50) {
            apexTouchScreen = 'settings';
          } else if (apexTouchScreen === 'settings' && x < 70 && y < 60) {
            apexTouchScreen = 'home';
          } else if (apexTouchScreen === 'settings' && x > 220 && y > 180) {
            apexBlindSwitchTapped = true;
          }
        }

        if (apexTouchScreen === 'home') {
          return [
            {
              text: 'Kadena',
              x: 96,
              y: 150,
              w: 108,
              h: 30,
            },
            {
              text: 'Quit app',
              x: 103,
              y: 340,
              w: 94,
              h: 28,
            },
          ];
        }

        return [
          {
            text: 'Kadena',
            x: 106,
            y: 20,
            w: 88,
            h: 28,
          },
          {
            text: 'Expert mode',
            x: 20,
            y: 100,
            w: 130,
            h: 28,
          },
          {
            text: 'Blind signing',
            x: 20,
            y: 200,
            w: 140,
            h: 28,
          },
        ];
      },
      async (baseUrl: string): Promise<void> => {
        await enableSpeculosBlindSigning(baseUrl, DeviceModelId.APEX, 2_000);
        expect(apexTouchScreen).toBe('home');
        expect(apexBlindSwitchTapped).toBe(true);
      },
    );
  });

  it('handles Apex blind-signing screens: variant labels, disabled-setting choice, and reject choices', async (): Promise<void> => {
    expect(
      isBlindSigningDisabledScreen([
        { text: 'This transaction cannot be' },
        { text: 'clear-signed' },
        { text: 'Go to settings' },
        { text: 'Reject transaction' },
      ]),
    ).toBe(true);
    expect(
      isBlindSigningDisabledScreen([
        { text: 'Blind signing ahead' },
        { text: 'Continue anyway' },
      ]),
    ).toBe(false);
    expect(getTouchFooterY(DeviceModelId.APEX)).toBe(368);

    await withFakeSpeculosServer(
      (): readonly SpeculosScreenEvent[] => [],
      async (
        baseUrl: string,
        actions: readonly RecordedAction[],
      ): Promise<void> => {
        // "Accept risk and continue" on the blind-signing warning is approved.
        const acceptSettle: number = await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.APEX,
          [
            { text: 'Blind signing ahead', x: 40, y: 120, w: 220, h: 28 },
            { text: 'Back to safety', x: 70, y: 300, w: 160, h: 28 },
            { text: 'Accept risk and continue', x: 50, y: 356, w: 200, h: 24 },
          ],
          'approve',
        );
        expect(acceptSettle).toBe(400);
        expect(actions[0]).toMatchObject({
          path: '/finger',
          body: { x: 150, y: 368 },
        });

        // Disabled blind signing can never be approved: the approver rejects it instead of hanging.
        const disabledSettle: number = await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.APEX,
          [
            {
              text: 'This transaction cannot be',
              x: 30,
              y: 140,
              w: 240,
              h: 24,
            },
            { text: 'clear-signed', x: 90, y: 166, w: 120, h: 24 },
            { text: 'Go to settings', x: 80, y: 300, w: 140, h: 28 },
            { text: 'Reject transaction', x: 70, y: 356, w: 160, h: 24 },
          ],
          'approve',
        );
        expect(disabledSettle).toBe(400);
        expect(actions[1]).toMatchObject({
          path: '/finger',
          body: { x: 150, y: 368 },
        });

        // Rejecter handles the "Reject transaction" label (not just exact "Reject").
        const rejectSettle: number = await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.APEX,
          [
            { text: 'Review transaction', x: 40, y: 120, w: 220, h: 28 },
            { text: 'Reject transaction', x: 70, y: 356, w: 160, h: 24 },
          ],
          'reject',
        );
        expect(rejectSettle).toBe(400);
        expect(actions[2]).toMatchObject({
          path: '/finger',
          body: { x: 150, y: 368 },
        });

        // Rejecter taps "Back to safety" on the blind-signing warning.
        await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.APEX,
          [
            { text: 'Blind signing ahead', x: 40, y: 120, w: 220, h: 28 },
            { text: 'Back to safety', x: 70, y: 300, w: 160, h: 28 },
            { text: 'Continue anyway', x: 80, y: 356, w: 140, h: 24 },
          ],
          'reject',
        );
        expect(actions[3]).toMatchObject({
          path: '/finger',
          body: { x: 150, y: 314 },
        });

        // Wrapped "Yes, reject" without a space is still recognised.
        await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.APEX,
          [{ text: 'Yes,reject', x: 100, y: 300, w: 100, h: 28 }],
          'reject',
        );
        expect(actions[4]).toMatchObject({
          path: '/finger',
          body: { x: 150, y: 314 },
        });

        // Unknown review screens are left untouched (no blind coordinate taps).
        const unknownSettle: number = await driveSpeculosScreenStep(
          baseUrl,
          DeviceModelId.APEX,
          [{ text: 'Hash', x: 20, y: 100, w: 50, h: 24 }],
          'approve',
        );
        expect(unknownSettle).toBe(0);
        expect(actions).toHaveLength(5);
      },
    );
  });

  it('verifies touch setting switch taps via screenshots and retries a missed tap', async (): Promise<void> => {
    let screen: 'home' | 'settings' = 'home';
    let switchOn: boolean = false;
    const switchTaps: Array<{ x: number; y: number }> = [];

    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/finger') {
          const x: number = Number(action.body.x);
          const y: number = Number(action.body.y);
          if (screen === 'home' && x > 400 && y < 60) {
            screen = 'settings';
          } else if (screen === 'settings' && x < 80 && y < 70) {
            screen = 'home';
          } else if (screen === 'settings') {
            switchTaps.push({ x, y });
            // Only the outermost column hits the switch on this fake device.
            if (x >= 430) {
              switchOn = !switchOn;
            }
          }
        }
        if (screen === 'home') {
          return [
            { text: 'Kadena', x: 174, y: 234, w: 132, h: 44 },
            { text: 'Quit app', x: 183, y: 534, w: 114, h: 36 },
          ];
        }
        return [
          { text: 'Kadena', x: 188, y: 30, w: 103, h: 36 },
          { text: 'Expert mode', x: 32, y: 300, w: 173, h: 36 },
        ];
      },
      async (baseUrl: string): Promise<void> => {
        await enableSpeculosExpertMode(baseUrl, DeviceModelId.FLEX, 6_000);
        expect(switchOn).toBe(true);
        expect(switchTaps).toEqual([
          { x: 419, y: 318 },
          { x: 439, y: 318 },
        ]);
        expect(screen).toBe('home');
      },
      (): Uint8Array =>
        new Uint8Array([screen === 'home' ? 0 : 1, switchOn ? 1 : 0]),
    );

    let stuckScreen: 'home' | 'settings' = 'home';
    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/finger') {
          const x: number = Number(action.body.x);
          const y: number = Number(action.body.y);
          if (stuckScreen === 'home' && x > 400 && y < 60) {
            stuckScreen = 'settings';
          }
        }
        return stuckScreen === 'home'
          ? [
              { text: 'Kadena', x: 174, y: 234, w: 132, h: 44 },
              { text: 'Quit app', x: 183, y: 534, w: 114, h: 36 },
            ]
          : [
              { text: 'Kadena', x: 188, y: 30, w: 103, h: 36 },
              { text: 'Expert mode', x: 32, y: 300, w: 173, h: 36 },
            ];
      },
      async (baseUrl: string): Promise<void> => {
        await expect(
          enableSpeculosExpertMode(baseUrl, DeviceModelId.FLEX, 6_000),
        ).rejects.toThrow(/had no visible effect/);
      },
      (): Uint8Array => new Uint8Array([stuckScreen === 'home' ? 0 : 1]),
    );
  }, 15_000);

  it('probes a second Apex settings page for Blind signing', async (): Promise<void> => {
    let apexScreen: 'home' | 'settings1' | 'settings2' = 'home';
    let blindTapY: number | undefined;

    await withFakeSpeculosServer(
      (action: RecordedAction | undefined): readonly SpeculosScreenEvent[] => {
        if (action?.path === '/finger') {
          const x: number = Number(action.body.x);
          const y: number = Number(action.body.y);
          if (apexScreen === 'home' && x > 240 && y < 50) {
            apexScreen = 'settings1';
          } else if (apexScreen !== 'home' && x < 70 && y < 60) {
            apexScreen = 'home';
          } else if (apexScreen === 'settings1' && x > 220 && y > 340) {
            apexScreen = 'settings2';
          } else if (apexScreen === 'settings2' && x > 220) {
            blindTapY = y;
          }
        }
        switch (apexScreen) {
          case 'home':
            return [
              { text: 'Kadena', x: 96, y: 150, w: 108, h: 30 },
              { text: 'Quit app', x: 103, y: 340, w: 94, h: 28 },
            ];
          case 'settings1':
            return [
              { text: 'Kadena', x: 106, y: 20, w: 88, h: 28 },
              { text: 'Expert mode', x: 20, y: 100, w: 130, h: 28 },
            ];
          case 'settings2':
            return [
              { text: 'Kadena', x: 106, y: 20, w: 88, h: 28 },
              { text: 'Blind signing', x: 20, y: 100, w: 140, h: 28 },
            ];
        }
      },
      async (baseUrl: string): Promise<void> => {
        await enableSpeculosBlindSigning(baseUrl, DeviceModelId.APEX, 4_000);
        expect(blindTapY).toBe(114);
        expect(apexScreen).toBe('home');
      },
    );
  });
});
