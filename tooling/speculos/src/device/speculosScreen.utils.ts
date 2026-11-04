import { DeviceModelId } from '@ledgerhq/device-management-kit';
import { isTouchDeviceModel } from '../container/speculos.utils';

export interface AutoApproverHandle {
  stop: () => void;
}

export interface SpeculosScreenEvent {
  readonly text: string;
  readonly x?: number;
  readonly y?: number;
  readonly w?: number;
  readonly h?: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export type SpeculosScreenPolicy = 'approve' | 'reject';

export function getEventHitboxCenter(
  event: SpeculosScreenEvent,
  fallback: ScreenPoint = { x: 150, y: 300 },
): ScreenPoint {
  const x: number =
    event.x !== undefined
      ? Math.round(event.x + (event.w !== undefined ? event.w / 2 : 20))
      : fallback.x;
  const y: number =
    event.y !== undefined
      ? Math.round(event.y + (event.h !== undefined ? event.h / 2 : 10))
      : fallback.y;
  return { x, y };
}

export function inferTouchScreenWidth(
  events: readonly SpeculosScreenEvent[],
  model: DeviceModelId,
): number {
  const centeredEvent: SpeculosScreenEvent | undefined = events.find(
    (event: SpeculosScreenEvent): boolean =>
      /^kadena$/i.test(event.text.trim()) &&
      event.x !== undefined &&
      event.w !== undefined,
  );
  if (centeredEvent?.x !== undefined && centeredEvent.w !== undefined) {
    return centeredEvent.x * 2 + centeredEvent.w;
  }
  switch (model) {
    case DeviceModelId.FLEX:
      return 480;
    case DeviceModelId.APEX:
      return 300;
    case DeviceModelId.STAX:
    default:
      return 400;
  }
}

export function getTouchRightControlX(
  model: DeviceModelId,
  events: readonly SpeculosScreenEvent[] = [],
): number {
  const width: number = inferTouchScreenWidth(events, model);
  return Math.round(width * 0.875);
}

/**
 * Vertical center of the bottom navigation/footer bar on NBGL touch devices.
 */
export function getTouchFooterY(model: DeviceModelId): number {
  switch (model) {
    case DeviceModelId.APEX:
      return 368;
    case DeviceModelId.FLEX:
      return 556;
    case DeviceModelId.STAX:
    default:
      return 620;
  }
}

/**
 * Formats screen events as a single human-readable line for diagnostics.
 */
export function formatScreenEvents(
  events: readonly SpeculosScreenEvent[],
): string {
  return (
    events
      .map((event: SpeculosScreenEvent): string => event.text)
      .join(' | ') || '<empty>'
  );
}

/**
 * Fetches the current Speculos framebuffer as PNG bytes, or `undefined` when unavailable.
 */
export async function fetchSpeculosScreenshot(
  baseUrl: string,
): Promise<Uint8Array | undefined> {
  try {
    const res: Response = await fetch(`${baseUrl}/screenshot`);
    if (!res.ok) {
      return undefined;
    }
    const bytes: Uint8Array = new Uint8Array(await res.arrayBuffer());
    return bytes.length > 0 ? bytes : undefined;
  } catch {
    return undefined;
  }
}

export function areBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i: number = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

export async function postFingerTap(
  baseUrl: string,
  x: number,
  y: number,
  delay: number = 0.08,
): Promise<void> {
  await fetch(`${baseUrl}/finger`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      x,
      y,
      action: 'press-and-release',
      delay,
    }),
  });
}

export async function postFingerSwipe(
  baseUrl: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  delay: number = 0.1,
): Promise<void> {
  await fetch(`${baseUrl}/finger`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      x: x1,
      y: y1,
      x2,
      y2,
      action: 'press-and-release',
      delay,
    }),
  });
}

export async function postButtonPress(
  baseUrl: string,
  button: 'left' | 'right' | 'both',
  delay: number = 0.05,
  action: 'press-and-release' | 'press' | 'release' = 'press-and-release',
): Promise<void> {
  await fetch(`${baseUrl}/button/${button}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      delay,
    }),
  });
}

export async function postAutomationRules(
  baseUrl: string,
  rules: ReadonlyArray<{ regexp: string; action: string }>,
): Promise<void> {
  await fetch(`${baseUrl}/automation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      version: 1,
      rules,
    }),
  });
}

export async function fetchSpeculosScreenEvents(
  baseUrl: string,
): Promise<readonly SpeculosScreenEvent[]> {
  const res: Response = await fetch(`${baseUrl}/events?currentscreenonly=true`);
  if (!res.ok) {
    return [];
  }
  const data = (await res.json()) as {
    events?: ReadonlyArray<SpeculosScreenEvent>;
  };
  return data.events ?? [];
}

export async function waitForScreenState(
  baseUrl: string,
  predicate: (events: readonly SpeculosScreenEvent[]) => boolean,
  timeoutMs: number = 5_000,
  pollIntervalMs: number = 40,
): Promise<readonly SpeculosScreenEvent[]> {
  const deadline: number = Date.now() + timeoutMs;
  let lastEvents: readonly SpeculosScreenEvent[] = [];
  while (Date.now() < deadline) {
    const events: readonly SpeculosScreenEvent[] =
      await fetchSpeculosScreenEvents(baseUrl);
    lastEvents = events;
    if (predicate(events)) {
      return events;
    }
    await new Promise((resolve): void => {
      setTimeout(resolve, pollIntervalMs);
    });
  }
  const screenSummary: string = formatScreenEvents(lastEvents);
  throw new Error(
    `Timed out waiting for expected Speculos screen state (last screen: "${screenSummary}")`,
  );
}

export function getScreenSignature(
  events: readonly SpeculosScreenEvent[],
): string {
  return events
    .map((event: SpeculosScreenEvent): string => event.text)
    .join('|');
}

function isTouchIdleOrStatusScreen(
  events: readonly SpeculosScreenEvent[],
): boolean {
  if (events.length === 0) {
    return true;
  }
  if (
    events.some((event: SpeculosScreenEvent): boolean =>
      /address verified|address verification cancelled|transaction signed|transaction rejected/i.test(
        event.text,
      ),
    )
  ) {
    return true;
  }
  const hasActivePrompt: boolean = events.some(
    (event: SpeculosScreenEvent): boolean =>
      /review|verify|confirm|approve|reject|cancel|hold to sign|swipe to|blind|path|amount|recipient|risk|chain|account|sign hash|sign transaction|sign transfer/i.test(
        event.text,
      ),
  );
  if (hasActivePrompt) {
    return false;
  }
  return events.some((event: SpeculosScreenEvent): boolean =>
    /quit app|cancelled/i.test(event.text),
  );
}

/**
 * Detects the NBGL "blind signing is disabled" choice screen (e.g. "This transaction cannot be
 * clear-signed" / "Enable blind signing in the settings" with "Go to settings" and
 * "Reject transaction"). It can never be approved, so the driver rejects it to fail fast.
 */
export function isBlindSigningDisabledScreen(
  events: readonly SpeculosScreenEvent[],
): boolean {
  const joined: string = events
    .map((event: SpeculosScreenEvent): string => event.text.trim())
    .join(' ');
  return /cannot be clear[-\s]?signed|enable blind[-\s]?signing|blind[-\s]?signing (must be|is not|is) (enabled|disabled)|go to settings/i.test(
    joined,
  );
}

const TOUCH_REJECT_CHOICE_PATTERN: RegExp =
  /^(reject|cancel)(\s+(transaction|message|hash|operation|request|signature))?\??$|^back to safety$/i;

const reportedUnhandledScreens: Set<string> = new Set();

function reportUnhandledTouchScreen(
  events: readonly SpeculosScreenEvent[],
  model: DeviceModelId,
  policy: SpeculosScreenPolicy,
): void {
  const signature: string = getScreenSignature(events);
  if (reportedUnhandledScreens.has(signature)) {
    return;
  }
  if (reportedUnhandledScreens.size > 200) {
    reportedUnhandledScreens.clear();
  }
  reportedUnhandledScreens.add(signature);
  const detail: string = events
    .map(
      (event: SpeculosScreenEvent): string =>
        `"${event.text}"@(${event.x ?? '?'},${event.y ?? '?'},${event.w ?? '?'}x${event.h ?? '?'})`,
    )
    .join(', ');
  // eslint-disable-next-line no-console
  console.warn(
    `[speculos-driver] no ${policy} action for ${model} screen: ${detail || '<empty>'}`,
  );
}

function isButtonIdleOrStatusScreen(
  events: readonly SpeculosScreenEvent[],
): boolean {
  if (events.length === 0) {
    return true;
  }
  if (
    events.some((event: SpeculosScreenEvent): boolean =>
      /address verified|address verification cancelled|transaction signed|transaction rejected/i.test(
        event.text,
      ),
    )
  ) {
    return true;
  }
  const hasActivePrompt: boolean = events.some(
    (event: SpeculosScreenEvent): boolean =>
      /review|verify|confirm|approve|reject|cancel|blind|warning|hash|path|amount|recipient|accept|chain|network/i.test(
        event.text,
      ),
  );
  if (hasActivePrompt) {
    return false;
  }
  const isHomeReady: boolean =
    events.some((event: SpeculosScreenEvent): boolean =>
      /ready/i.test(event.text),
    ) &&
    events.some((event: SpeculosScreenEvent): boolean =>
      /kadena/i.test(event.text),
    );
  if (isHomeReady) {
    return true;
  }
  return events.some((event: SpeculosScreenEvent): boolean =>
    /quit|version|cancelled/i.test(event.text),
  );
}

/**
 * Executes a single screen-driver interaction step based on the current Speculos screen events.
 * Returns the settle delay in milliseconds to wait after an interaction, or 0 if no interaction was needed.
 */
export async function driveSpeculosScreenStep(
  baseUrl: string,
  model: DeviceModelId,
  events: readonly SpeculosScreenEvent[],
  policy: SpeculosScreenPolicy,
): Promise<number> {
  if (isTouchDeviceModel(model)) {
    if (isTouchIdleOrStatusScreen(events)) {
      return 0;
    }

    const rejectChoiceEv: SpeculosScreenEvent | undefined = events.find(
      (event: SpeculosScreenEvent): boolean =>
        TOUCH_REJECT_CHOICE_PATTERN.test(event.text.trim()),
    );

    if (isBlindSigningDisabledScreen(events)) {
      // Can never be approved: reject so the pending APDU returns instead of hanging the device.
      if (policy === 'approve') {
        // eslint-disable-next-line no-console
        console.warn(
          `[speculos-driver] blind signing is disabled on ${model}; rejecting screen: ${formatScreenEvents(events)}`,
        );
      }
      if (rejectChoiceEv) {
        const point: ScreenPoint = getEventHitboxCenter(rejectChoiceEv, {
          x: Math.round(inferTouchScreenWidth(events, model) / 2),
          y: getTouchFooterY(model),
        });
        await postFingerTap(baseUrl, point.x, point.y, 0.1);
        return 400;
      }
      reportUnhandledTouchScreen(events, model, policy);
      return 0;
    }

    if (policy === 'approve') {
      const goBackEv: SpeculosScreenEvent | undefined = events.find(
        (event: SpeculosScreenEvent): boolean =>
          /^go back(\s+to(\s+transaction)?)?$/i.test(event.text.trim()),
      );
      const holdEv: SpeculosScreenEvent | undefined = events.find(
        (event: SpeculosScreenEvent): boolean =>
          /hold to (sign|approve|confirm)/i.test(event.text),
      );
      const confirmEv: SpeculosScreenEvent | undefined = events.find(
        (event: SpeculosScreenEvent): boolean =>
          /^(confirm|approve|continue(\s+anyway)?|accept(\s+risk)?(\s+and\s+continue)?|i\s+accept(\s+the)?\s+risks?|i\s+understand)$/i.test(
            event.text.trim(),
          ),
      );
      const swipeEv: SpeculosScreenEvent | undefined = events.find(
        (event: SpeculosScreenEvent): boolean =>
          /swipe to (continue|sign|review)/i.test(event.text),
      );
      const footerRejectEv: SpeculosScreenEvent | undefined = events.find(
        (event: SpeculosScreenEvent): boolean =>
          /^(reject|cancel)$/i.test(event.text.trim()),
      );

      if (goBackEv) {
        const rightX: number = getTouchRightControlX(model, events);
        const point: ScreenPoint = getEventHitboxCenter(goBackEv, {
          x: rightX,
          y: model === DeviceModelId.APEX ? 365 : 620,
        });
        const tapX: number = goBackEv.x !== undefined ? point.x : rightX;
        await postFingerTap(baseUrl, tapX, point.y, 0.08);
        return 600;
      }

      if (holdEv) {
        const width: number = inferTouchScreenWidth(events, model);
        const point: ScreenPoint = getEventHitboxCenter(holdEv, {
          x: Math.round(width / 2),
          y: model === DeviceModelId.APEX ? 320 : 480,
        });
        await postFingerTap(baseUrl, point.x, point.y, 3.5);
        return 700;
      }

      if (swipeEv) {
        const width: number = inferTouchScreenWidth(events, model);
        const y: number =
          swipeEv.y !== undefined
            ? swipeEv.y
            : model === DeviceModelId.APEX
              ? 200
              : 300;
        await postFingerSwipe(
          baseUrl,
          Math.round(width * 0.85),
          y,
          Math.round(width * 0.15),
          y,
          0.1,
        );
        return 600;
      }

      if (confirmEv) {
        const point: ScreenPoint = getEventHitboxCenter(confirmEv, {
          x: model === DeviceModelId.APEX ? 150 : 170,
          y: model === DeviceModelId.APEX ? 295 : 460,
        });
        await postFingerTap(baseUrl, point.x, point.y, 0.1);
        return 400;
      }

      if (footerRejectEv) {
        const rightX: number = getTouchRightControlX(model, events);
        const point: ScreenPoint = getEventHitboxCenter(footerRejectEv, {
          x: rightX,
          y: model === DeviceModelId.APEX ? 365 : 620,
        });
        await postFingerTap(baseUrl, rightX, point.y, 0.08);
        return 600;
      }

      reportUnhandledTouchScreen(events, model, policy);
      return 0;
    }

    const confirmRejectEv: SpeculosScreenEvent | undefined = events.find(
      (event: SpeculosScreenEvent): boolean =>
        /^yes,?\s*reject/i.test(event.text.trim()),
    );
    const rejectOrCancelEv: SpeculosScreenEvent | undefined = rejectChoiceEv;

    if (confirmRejectEv) {
      const point: ScreenPoint = getEventHitboxCenter(confirmRejectEv, {
        x: Math.round(inferTouchScreenWidth(events, model) / 2),
        y: model === DeviceModelId.APEX ? 330 : 538,
      });
      await postFingerTap(baseUrl, point.x, point.y, 0.1);
      return 400;
    }

    if (rejectOrCancelEv) {
      const point: ScreenPoint = getEventHitboxCenter(rejectOrCancelEv, {
        x: 55,
        y: getTouchFooterY(model),
      });
      await postFingerTap(baseUrl, point.x, point.y, 0.1);
      return 400;
    }

    reportUnhandledTouchScreen(events, model, policy);
    return 0;
  }

  if (isButtonIdleOrStatusScreen(events)) {
    return 0;
  }

  if (
    events.some((event: SpeculosScreenEvent): boolean =>
      /^app settings$/i.test(event.text.trim()),
    )
  ) {
    await postButtonPress(baseUrl, 'left', 0.05);
    return 150;
  }

  if (policy === 'approve') {
    if (
      events.some((event: SpeculosScreenEvent): boolean =>
        /^(accept\s+risk|and\s+approve|approve(\s+transaction)?|confirm|sign(\s+transaction)?\??)$/i.test(
          event.text.trim(),
        ),
      )
    ) {
      await postButtonPress(baseUrl, 'both', 0.05);
      return 300;
    }
    if (
      events.some((event: SpeculosScreenEvent): boolean =>
        /^blind signing ahead$/i.test(event.text.trim()),
      )
    ) {
      await postButtonPress(baseUrl, 'both', 0.05);
      return 150;
    }
    if (
      events.some((event: SpeculosScreenEvent): boolean =>
        /^reject$|^cancel$|^reject transaction\??$/i.test(event.text.trim()),
      )
    ) {
      await postButtonPress(baseUrl, 'left', 0.05);
    } else {
      await postButtonPress(baseUrl, 'right', 0.05);
    }
    return 150;
  }

  if (
    events.some((event: SpeculosScreenEvent): boolean =>
      /^reject$|^cancel$|^reject transaction\??$/i.test(event.text.trim()),
    )
  ) {
    await postButtonPress(baseUrl, 'both', 0.05);
    return 300;
  }
  await postButtonPress(baseUrl, 'right', 0.05);
  return 150;
}

export function startSpeculosScreenDriver(
  baseUrlOrGetter: string | (() => string),
  modelOrGetter: DeviceModelId | (() => DeviceModelId) = DeviceModelId.NANO_SP,
  policy: SpeculosScreenPolicy = 'approve',
): AutoApproverHandle {
  let active: boolean = true;
  let inFlight: boolean = false;
  const resolveUrl =
    typeof baseUrlOrGetter === 'function'
      ? baseUrlOrGetter
      : (): string => baseUrlOrGetter;
  const resolveModel =
    typeof modelOrGetter === 'function'
      ? modelOrGetter
      : (): DeviceModelId => modelOrGetter;

  const loop = async (): Promise<void> => {
    while (active) {
      const baseUrl: string = resolveUrl();
      const model: DeviceModelId = resolveModel();
      const isTouch: boolean = isTouchDeviceModel(model);
      if (!inFlight) {
        try {
          inFlight = true;
          const events: readonly SpeculosScreenEvent[] =
            await fetchSpeculosScreenEvents(baseUrl);
          const prevSig: string = getScreenSignature(events);
          const wasButtonActive: boolean =
            !isTouch && !isButtonIdleOrStatusScreen(events);
          const settleMs: number = await driveSpeculosScreenStep(
            baseUrl,
            model,
            events,
            policy,
          );
          if (settleMs > 0 && active) {
            await new Promise((resolve): void => {
              setTimeout(resolve, settleMs);
            });
          }
          if (wasButtonActive && active) {
            const transitionTimeoutMs: number = settleMs >= 300 ? 1_500 : 1_200;
            const deadline: number = Date.now() + transitionTimeoutMs;
            while (active && Date.now() < deadline) {
              const nextEvents: readonly SpeculosScreenEvent[] =
                await fetchSpeculosScreenEvents(baseUrl);
              if (
                nextEvents.length > 0 &&
                getScreenSignature(nextEvents) !== prevSig
              ) {
                break;
              }
              await new Promise((resolve): void => {
                setTimeout(resolve, 40);
              });
            }
          }
        } catch {
          // ignore transient poll errors
        } finally {
          inFlight = false;
        }
      }
      await new Promise((resolve): void => {
        setTimeout(resolve, isTouch ? 150 : 80);
      });
    }
  };

  void loop();

  return {
    stop: (): void => {
      active = false;
    },
  };
}

export function startSpeculosDeviceApprover(
  baseUrlOrGetter: string | (() => string),
  modelOrGetter: DeviceModelId | (() => DeviceModelId) = DeviceModelId.NANO_SP,
): AutoApproverHandle {
  return startSpeculosScreenDriver(baseUrlOrGetter, modelOrGetter, 'approve');
}

export function startSpeculosDeviceRejecter(
  baseUrlOrGetter: string | (() => string),
  modelOrGetter: DeviceModelId | (() => DeviceModelId) = DeviceModelId.NANO_SP,
): AutoApproverHandle {
  return startSpeculosScreenDriver(baseUrlOrGetter, modelOrGetter, 'reject');
}
