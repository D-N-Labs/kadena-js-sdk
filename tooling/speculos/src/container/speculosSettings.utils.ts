import { DeviceModelId } from '@ledgerhq/device-management-kit';
import {
  areBytesEqual,
  fetchSpeculosScreenEvents,
  fetchSpeculosScreenshot,
  formatScreenEvents,
  getEventHitboxCenter,
  getScreenSignature,
  getTouchFooterY,
  getTouchRightControlX,
  inferTouchScreenWidth,
  postButtonPress,
  postFingerTap,
  type SpeculosScreenEvent,
  waitForScreenState,
} from '../device/speculosScreen.utils';
import { isTouchDeviceModel } from './speculos.utils';

/**
 * Kadena Ledger app settings that can be switched on through the device UI.
 */
export type SpeculosAppSetting = 'expert-mode' | 'blind-signing';

const SETTING_TITLE_PATTERNS: Readonly<Record<SpeculosAppSetting, RegExp>> = {
  'expert-mode': /^expert\s*mode:?$/i,
  'blind-signing': /^(blind|hash)\s*(sign|signing):?$/i,
};

const SETTINGS_PAGE_PATTERN: RegExp =
  /^(expert\s*mode|(blind|hash)\s*(sign|signing)):?$/i;

function isSettingTitle(
  event: SpeculosScreenEvent,
  setting: SpeculosAppSetting,
): boolean {
  return SETTING_TITLE_PATTERNS[setting].test(event.text.trim());
}

function hasSettingTitle(
  events: readonly SpeculosScreenEvent[],
  setting: SpeculosAppSetting,
): boolean {
  if (
    events.some((event: SpeculosScreenEvent): boolean =>
      isSettingTitle(event, setting),
    )
  ) {
    return true;
  }
  const joined: string = events
    .map((event: SpeculosScreenEvent): string => event.text.trim())
    .join(' ');
  return setting === 'expert-mode'
    ? /\bexpert\s+mode\b/i.test(joined)
    : /\b(blind|hash)\s+(sign|signing)\b/i.test(joined);
}

function hasEnabledLabel(events: readonly SpeculosScreenEvent[]): boolean {
  if (
    events.some((event: SpeculosScreenEvent): boolean =>
      /^(enabled|on|yes)$/i.test(event.text.trim()),
    )
  ) {
    return true;
  }
  const joined: string = events
    .map((event: SpeculosScreenEvent): string => event.text.trim())
    .join(' ');
  return /\b(enabled|on|yes)\b/i.test(joined);
}

function isSettingsPageTitle(event: SpeculosScreenEvent): boolean {
  return SETTINGS_PAGE_PATTERN.test(event.text.trim());
}

export interface EnableSpeculosSettingOptions {
  readonly fallbackToExpertMode?: boolean;
}

async function waitForScreenshotChange(
  baseUrl: string,
  before: Uint8Array,
  timeoutMs: number,
): Promise<boolean> {
  const deadline: number = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve): void => {
      setTimeout(resolve, 100);
    });
    const after: Uint8Array | undefined =
      await fetchSpeculosScreenshot(baseUrl);
    if (!after || !areBytesEqual(before, after)) {
      return true;
    }
  }
  return false;
}

/**
 * Taps the switch of a touch settings row and verifies (via a framebuffer diff, when the
 * Speculos `/screenshot` endpoint is available) that the tap actually toggled something.
 * Switch state is not exposed through text events, so a missed tap would otherwise be silent.
 */
async function tapTouchSettingSwitch(
  baseUrl: string,
  model: DeviceModelId,
  settingEvent: SpeculosScreenEvent,
  settingsEvents: readonly SpeculosScreenEvent[],
  setting: SpeculosAppSetting,
): Promise<void> {
  const width: number = inferTouchScreenWidth(settingsEvents, model);
  const rightX: number = getTouchRightControlX(model, settingsEvents);
  const rowY: number = getEventHitboxCenter(settingEvent, {
    x: rightX,
    y: model === DeviceModelId.APEX ? 215 : 310,
  }).y;
  const candidates: ReadonlyArray<{ x: number; y: number }> = [
    { x: rightX, y: rowY },
    { x: width - (model === DeviceModelId.APEX ? 30 : 40), y: rowY },
  ];

  for (const point of candidates) {
    const before: Uint8Array | undefined =
      await fetchSpeculosScreenshot(baseUrl);
    await postFingerTap(baseUrl, point.x, point.y, 0.08);
    if (!before) {
      // Cannot verify without screenshots; keep the legacy single-tap behaviour.
      return;
    }
    if (await waitForScreenshotChange(baseUrl, before, 1_500)) {
      return;
    }
  }

  throw new Error(
    `Tapping the "${setting}" switch on ${model} had no visible effect (screen: "${formatScreenEvents(settingsEvents)}")`,
  );
}

/**
 * Taps the right footer arrow of a touch settings screen and returns the new page events
 * when it is another settings page, or the original events when there is no next page.
 */
async function probeNextTouchSettingsPage(
  baseUrl: string,
  model: DeviceModelId,
  settingsEvents: readonly SpeculosScreenEvent[],
  isTarget: (event: SpeculosScreenEvent) => boolean,
): Promise<readonly SpeculosScreenEvent[]> {
  const prevSig: string = getScreenSignature(settingsEvents);
  await postFingerTap(
    baseUrl,
    getTouchRightControlX(model, settingsEvents),
    getTouchFooterY(model),
    0.08,
  );
  try {
    const next: readonly SpeculosScreenEvent[] = await waitForScreenState(
      baseUrl,
      (events: readonly SpeculosScreenEvent[]): boolean =>
        events.length > 0 && getScreenSignature(events) !== prevSig,
      800,
    );
    if (next.some(isTarget) || next.some(isSettingsPageTitle)) {
      return next;
    }
    // eslint-disable-next-line no-console
    console.warn(
      `[speculos-settings] unexpected screen after settings page probe on ${model}: ${formatScreenEvents(next)}`,
    );
    return next;
  } catch {
    return settingsEvents;
  }
}

export async function enableSpeculosExpertMode(
  baseUrl: string,
  model: DeviceModelId,
  timeoutMs: number = 30_000,
): Promise<void> {
  await enableSpeculosSetting(baseUrl, model, 'expert-mode', timeoutMs);
}

export async function enableSpeculosBlindSigning(
  baseUrl: string,
  model: DeviceModelId,
  timeoutMs: number = 30_000,
  options: EnableSpeculosSettingOptions = {},
): Promise<void> {
  await enableSpeculosSetting(
    baseUrl,
    model,
    'blind-signing',
    timeoutMs,
    options,
  );
}

export async function enableSpeculosSetting(
  baseUrl: string,
  model: DeviceModelId,
  setting: SpeculosAppSetting,
  timeoutMs: number = 30_000,
  options: EnableSpeculosSettingOptions = {},
): Promise<void> {
  const deadline: number = Date.now() + timeoutMs;
  const isTarget = (event: SpeculosScreenEvent): boolean =>
    isSettingTitle(event, setting);
  const isExpertModeTitle = (event: SpeculosScreenEvent): boolean =>
    isSettingTitle(event, 'expert-mode');

  if (isTouchDeviceModel(model)) {
    const defaultHeaderY: number = model === DeviceModelId.APEX ? 48 : 35;
    const initialEvents: readonly SpeculosScreenEvent[] =
      await waitForScreenState(
        baseUrl,
        (events: readonly SpeculosScreenEvent[]): boolean =>
          events.some((event: SpeculosScreenEvent): boolean =>
            /^kadena$/i.test(event.text.trim()),
          ) || events.some(isSettingsPageTitle),
        Math.max(1_000, deadline - Date.now()),
      );

    let settingsEvents: readonly SpeculosScreenEvent[] = initialEvents;
    if (!settingsEvents.some(isSettingsPageTitle)) {
      const screenWidth: number = inferTouchScreenWidth(initialEvents, model);
      const titleEvent: SpeculosScreenEvent | undefined = initialEvents.find(
        (event: SpeculosScreenEvent): boolean =>
          /^kadena$/i.test(event.text.trim()),
      );
      const gearX: number =
        model === DeviceModelId.APEX ? 248 : screenWidth - 35;
      const gearY: number =
        model === DeviceModelId.APEX
          ? 48
          : titleEvent?.h !== undefined
            ? Math.round(titleEvent.h * 0.85)
            : defaultHeaderY;

      await postFingerTap(baseUrl, gearX, gearY, 0.08);
      settingsEvents = await waitForScreenState(
        baseUrl,
        (events: readonly SpeculosScreenEvent[]): boolean =>
          events.some(isSettingsPageTitle),
        Math.max(1_000, deadline - Date.now()),
      );
    }

    if (!settingsEvents.some(isTarget)) {
      try {
        settingsEvents = await waitForScreenState(
          baseUrl,
          (events: readonly SpeculosScreenEvent[]): boolean =>
            events.some(isTarget),
          Math.min(
            1_000,
            Math.max(250, Math.floor((deadline - Date.now()) * 0.4)),
          ),
        );
      } catch {
        settingsEvents = await fetchSpeculosScreenEvents(baseUrl);
      }
    }

    if (!settingsEvents.some(isTarget) && model === DeviceModelId.APEX) {
      settingsEvents = await probeNextTouchSettingsPage(
        baseUrl,
        model,
        settingsEvents,
        isTarget,
      );
    }

    const isBlindSigningTitle = (event: SpeculosScreenEvent): boolean =>
      isSettingTitle(event, 'blind-signing');

    const settingEvent: SpeculosScreenEvent | undefined =
      settingsEvents.find(isTarget) ??
      (setting === 'blind-signing' && options.fallbackToExpertMode
        ? settingsEvents.find(isExpertModeTitle)
        : setting === 'expert-mode'
          ? settingsEvents.find(isBlindSigningTitle)
          : undefined);

    if (
      !settingEvent &&
      setting !== 'blind-signing' &&
      setting !== 'expert-mode'
    ) {
      throw new Error(
        `Setting "${setting}" not found on screen (last screen: "${formatScreenEvents(settingsEvents)}")`,
      );
    }

    if (settingEvent) {
      await tapTouchSettingSwitch(
        baseUrl,
        model,
        settingEvent,
        settingsEvents,
        setting,
      );
    }

    await new Promise((resolve): void => {
      setTimeout(resolve, 120);
    });

    const headerEvent: SpeculosScreenEvent | undefined = settingsEvents.find(
      (event: SpeculosScreenEvent): boolean =>
        /^kadena$/i.test(event.text.trim()),
    );
    const anchorEvent: SpeculosScreenEvent | undefined =
      settingEvent ?? settingsEvents.find(isSettingsPageTitle);
    const backX: number =
      model === DeviceModelId.APEX ? 24 : (anchorEvent?.x ?? 24) + 10;
    const backY: number =
      model === DeviceModelId.APEX
        ? 35
        : headerEvent?.y !== undefined
          ? Math.round(headerEvent.y + (headerEvent.h ?? 30) / 2)
          : defaultHeaderY;

    await postFingerTap(baseUrl, backX, backY, 0.08);
    await waitForScreenState(
      baseUrl,
      (events: readonly SpeculosScreenEvent[]): boolean =>
        events.some((event: SpeculosScreenEvent): boolean =>
          /quit app/i.test(event.text),
        ) &&
        events.some((event: SpeculosScreenEvent): boolean =>
          /^kadena$/i.test(event.text.trim()),
        ) &&
        !events.some(isSettingsPageTitle),
      Math.max(1_000, deadline - Date.now()),
    );
    return;
  }

  const isSettingsMenuEntry = (event: SpeculosScreenEvent): boolean =>
    /^(app\s+)?settings$|^configuration$/i.test(event.text.trim());
  const isEndOfSettingsMenu = (event: SpeculosScreenEvent): boolean =>
    /^(back|quit|quit app)$/i.test(event.text.trim());
  const isReadyScreen = (
    events: readonly SpeculosScreenEvent[],
    initialSig: string,
  ): boolean =>
    events.some((event: SpeculosScreenEvent): boolean =>
      /ready/i.test(event.text),
    ) ||
    (initialSig.length > 0 && getScreenSignature(events) === initialSig);

  const initialButtonEvents: readonly SpeculosScreenEvent[] =
    await fetchSpeculosScreenEvents(baseUrl);
  const initialSig: string = getScreenSignature(initialButtonEvents);

  let enteredAppSettings: boolean = false;
  let steppedFromInitial: boolean = false;

  while (Date.now() < deadline) {
    const events: readonly SpeculosScreenEvent[] =
      await fetchSpeculosScreenEvents(baseUrl);
    const prevSig: string = getScreenSignature(events);

    if (hasSettingTitle(events, setting)) {
      if (!hasEnabledLabel(events)) {
        await postButtonPress(baseUrl, 'both', 0.1);
        await waitForScreenState(
          baseUrl,
          (next: readonly SpeculosScreenEvent[]): boolean =>
            hasSettingTitle(next, setting) && hasEnabledLabel(next),
          Math.max(500, deadline - Date.now()),
        );
      }
      break;
    }

    if (
      setting === 'blind-signing' &&
      hasSettingTitle(events, 'expert-mode') &&
      !hasEnabledLabel(events)
    ) {
      await postButtonPress(baseUrl, 'both', 0.1);
      await waitForScreenState(
        baseUrl,
        (next: readonly SpeculosScreenEvent[]): boolean =>
          hasSettingTitle(next, 'expert-mode') && hasEnabledLabel(next),
        Math.max(500, deadline - Date.now()),
      );
      await new Promise((resolve): void => {
        setTimeout(resolve, 200);
      });
      continue;
    }

    if (
      events.some(isEndOfSettingsMenu) ||
      (steppedFromInitial && isReadyScreen(events, initialSig))
    ) {
      break;
    }

    const hasAppSettings: boolean =
      !enteredAppSettings && events.some(isSettingsMenuEntry);
    if (hasAppSettings) {
      enteredAppSettings = true;
    }
    steppedFromInitial = true;
    await postButtonPress(baseUrl, hasAppSettings ? 'both' : 'right', 0.1);

    try {
      await waitForScreenState(
        baseUrl,
        (next: readonly SpeculosScreenEvent[]): boolean =>
          next.length > 0 && getScreenSignature(next) !== prevSig,
        Math.min(1_500, Math.max(500, deadline - Date.now())),
      );
    } catch {
      break;
    }
  }

  let exitedSubmenu: boolean = false;

  while (Date.now() < deadline) {
    const events: readonly SpeculosScreenEvent[] =
      await fetchSpeculosScreenEvents(baseUrl);
    const prevSig: string = getScreenSignature(events);

    if (isReadyScreen(events, initialSig)) {
      return;
    }

    if (
      events.some((event: SpeculosScreenEvent): boolean =>
        /^back$/i.test(event.text.trim()),
      )
    ) {
      exitedSubmenu = true;
      await postButtonPress(baseUrl, 'both', 0.1);
    } else if (
      !enteredAppSettings ||
      exitedSubmenu ||
      events.some(isSettingsMenuEntry)
    ) {
      await postButtonPress(baseUrl, 'left', 0.1);
    } else {
      await postButtonPress(baseUrl, 'right', 0.1);
    }

    await waitForScreenState(
      baseUrl,
      (next: readonly SpeculosScreenEvent[]): boolean =>
        next.length > 0 && getScreenSignature(next) !== prevSig,
      Math.max(500, deadline - Date.now()),
    );
  }

  throw new Error(
    `Timed out returning to home screen after enabling "${setting}"`,
  );
}
