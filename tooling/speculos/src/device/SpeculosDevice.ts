import type { DeviceModelId } from '@ledgerhq/device-management-kit';
import {
  getSpeculosLayout,
  rectCenter,
  type ScreenRect,
  type SpeculosDeviceLayout,
  type TouchZoneName,
} from './layouts';
import {
  areBytesEqual,
  driveSpeculosScreenStep,
  formatScreenEvents,
  getScreenSignature,
  type SpeculosScreenEvent,
  type SpeculosScreenPolicy,
} from './speculosScreen.utils';

export type HardwareButton = 'left' | 'right' | 'both';

/** One consistent capture of the device: the text events and the framebuffer they belong to. */
export interface ScreenSnapshot {
  readonly events: readonly SpeculosScreenEvent[];
  readonly png: Buffer;
  /** Text-only signature (`a|b|c`), stable across visual-only changes such as switch toggles. */
  readonly text: string;
  readonly capturedAt: number;
}

/** Something the device can do on the current screen, as shown in the annotated screenshot. */
export type ScreenAction =
  | {
      readonly kind: 'tap';
      readonly source: 'event' | 'zone';
      readonly label: string;
      readonly rect: ScreenRect;
    }
  | { readonly kind: 'button'; readonly button: HardwareButton };

/** Receives every interaction and capture so it can be recorded into a test report. */
export interface ScreenObserver {
  onAction?(description: string): void;
  onCapture?(snapshot: ScreenSnapshot, label: string): Promise<void>;
}

export interface WaitOptions {
  readonly timeout?: number;
}

export type TextMatcher = string | RegExp;

function matches(matcher: TextMatcher, text: string): boolean {
  return typeof matcher === 'string'
    ? text.trim().toLowerCase() === matcher.trim().toLowerCase()
    : matcher.test(text);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve): void => {
    setTimeout(resolve, ms);
  });
}

function describeEvents(events: readonly SpeculosScreenEvent[]): string {
  return (
    events
      .map(
        (event: SpeculosScreenEvent): string =>
          `"${event.text}"@(${event.x ?? '?'},${event.y ?? '?'} ${event.w ?? '?'}x${event.h ?? '?'})`,
      )
      .join(', ') || '<empty>'
  );
}

export class SpeculosScreenError extends Error {
  public readonly snapshot: ScreenSnapshot | undefined;

  constructor(message: string, snapshot?: ScreenSnapshot) {
    super(
      snapshot
        ? `${message}\n  screen: ${describeEvents(snapshot.events)}`
        : message,
    );
    this.name = 'SpeculosScreenError';
    this.snapshot = snapshot;
  }
}

/**
 * Lazily resolved reference to a text event on screen, modelled after Playwright locators:
 * every action re-reads the screen and auto-waits for the text to appear.
 */
export class ScreenLocator {
  constructor(
    private readonly device: SpeculosDevice,
    private readonly matcher: TextMatcher,
    private readonly nth: number = 0,
  ) {}

  public describe(): string {
    return `text ${String(this.matcher)}${this.nth > 0 ? ` (#${this.nth})` : ''}`;
  }

  public async all(): Promise<readonly SpeculosScreenEvent[]> {
    const events: readonly SpeculosScreenEvent[] = await this.device.events();
    return events.filter((event: SpeculosScreenEvent): boolean =>
      matches(this.matcher, event.text),
    );
  }

  public async isVisible(): Promise<boolean> {
    return (await this.all()).length > this.nth;
  }

  /** Waits until the text is on screen and returns its event (text + hitbox). */
  public async waitFor(
    options: WaitOptions = {},
  ): Promise<SpeculosScreenEvent> {
    const timeout: number = options.timeout ?? this.device.defaultTimeout;
    const deadline: number = Date.now() + timeout;
    while (Date.now() < deadline) {
      const found: readonly SpeculosScreenEvent[] = await this.all();
      const event: SpeculosScreenEvent | undefined = found[this.nth];
      if (event) {
        return event;
      }
      await sleep(this.device.pollInterval);
    }
    throw new SpeculosScreenError(
      `Timed out after ${timeout}ms waiting for ${this.describe()}`,
      await this.device.snapshot().catch((): undefined => undefined),
    );
  }

  public async waitForHidden(options: WaitOptions = {}): Promise<void> {
    const timeout: number = options.timeout ?? this.device.defaultTimeout;
    const deadline: number = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (!(await this.isVisible())) {
        return;
      }
      await sleep(this.device.pollInterval);
    }
    throw new SpeculosScreenError(
      `Timed out after ${timeout}ms waiting for ${this.describe()} to disappear`,
      await this.device.snapshot().catch((): undefined => undefined),
    );
  }

  public async boundingBox(options: WaitOptions = {}): Promise<ScreenRect> {
    const event: SpeculosScreenEvent = await this.waitFor(options);
    return {
      x: event.x ?? 0,
      y: event.y ?? 0,
      w: event.w ?? 0,
      h: event.h ?? 0,
    };
  }

  /** Taps the center of the text hitbox (touch devices only). */
  public async tap(options: WaitOptions = {}): Promise<void> {
    const rect: ScreenRect = await this.boundingBox(options);
    await this.device.tapRect(rect, this.describe());
  }

  /** Long-presses the center of the text hitbox, e.g. "Hold to sign". */
  public async hold(
    seconds: number = 3.5,
    options: WaitOptions = {},
  ): Promise<void> {
    const rect: ScreenRect = await this.boundingBox(options);
    const { x, y } = rectCenter(rect);
    await this.device.hold(x, y, seconds, this.describe());
  }
}

export interface SpeculosDeviceOptions {
  readonly url: string;
  readonly model: DeviceModelId;
  readonly observer?: ScreenObserver;
  readonly defaultTimeout?: number;
  readonly pollInterval?: number;
}

export interface ReviewOptions {
  /** Name used for recorded steps (attachments / golden snapshots). */
  readonly name?: string;
  /** Max time the whole review may take. */
  readonly timeout?: number;
  /** Fail when the screen stays identical and unhandled for this long. */
  readonly stuckTimeout?: number;
  /**
   * Custom per-screen handlers evaluated before the built-in approve/reject driver.
   * Return `true` when the handler interacted with the device.
   */
  readonly handlers?: ReadonlyArray<
    (snapshot: ScreenSnapshot, device: SpeculosDevice) => Promise<boolean>
  >;
}

export interface ReviewResult<T> {
  readonly value: T;
  /** Every distinct screen shown while the request was pending, in order. */
  readonly steps: readonly ScreenSnapshot[];
}

/**
 * Drives a Speculos emulator through its REST API: screenshots, text events with hitboxes,
 * buttons, taps, swipes and long presses. Independent of any test runner.
 */
export class SpeculosDevice {
  public readonly url: string;
  public readonly model: DeviceModelId;
  public readonly layout: SpeculosDeviceLayout;
  public readonly defaultTimeout: number;
  public readonly pollInterval: number;
  private observer: ScreenObserver | undefined;

  constructor(options: SpeculosDeviceOptions) {
    this.url = options.url.replace(/\/$/, '');
    this.model = options.model;
    this.layout = getSpeculosLayout(options.model);
    this.observer = options.observer;
    this.defaultTimeout = options.defaultTimeout ?? 10_000;
    this.pollInterval = options.pollInterval ?? 50;
  }

  public get isTouch(): boolean {
    return this.layout.input === 'touch';
  }

  public setObserver(observer: ScreenObserver | undefined): void {
    this.observer = observer;
  }

  // ---------------------------------------------------------------- reading the screen

  public async events(): Promise<readonly SpeculosScreenEvent[]> {
    const res: Response = await fetch(
      `${this.url}/events?currentscreenonly=true`,
    );
    if (!res.ok) {
      throw new Error(`Speculos /events returned HTTP ${res.status}`);
    }
    const body = (await res.json()) as { events?: SpeculosScreenEvent[] };
    return body.events ?? [];
  }

  public async texts(): Promise<readonly string[]> {
    return (await this.events()).map(
      (event: SpeculosScreenEvent): string => event.text,
    );
  }

  public async screenshot(): Promise<Buffer> {
    const res: Response = await fetch(`${this.url}/screenshot`);
    if (!res.ok) {
      throw new Error(`Speculos /screenshot returned HTTP ${res.status}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  /**
   * Captures events and framebuffer together. Re-reads the events after the screenshot so the
   * pair is guaranteed to describe the same screen.
   */
  public async snapshot(): Promise<ScreenSnapshot> {
    for (let attempt: number = 0; attempt < 5; attempt += 1) {
      const before: readonly SpeculosScreenEvent[] = await this.events();
      const png: Buffer = await this.screenshot();
      const after: readonly SpeculosScreenEvent[] = await this.events();
      if (getScreenSignature(before) === getScreenSignature(after)) {
        return {
          events: after,
          png,
          text: getScreenSignature(after),
          capturedAt: Date.now(),
        };
      }
      await sleep(this.pollInterval);
    }
    const events: readonly SpeculosScreenEvent[] = await this.events();
    return {
      events,
      png: await this.screenshot(),
      text: getScreenSignature(events),
      capturedAt: Date.now(),
    };
  }

  /**
   * Waits until the text events have been unchanged for `settleMs` (animations / page
   * transitions done), then captures. Polls `/events` only: `/screenshot` costs ~1s per call.
   */
  public async stableSnapshot(
    options: WaitOptions & { settleMs?: number } = {},
  ): Promise<ScreenSnapshot> {
    const timeout: number = options.timeout ?? this.defaultTimeout;
    const settleMs: number = options.settleMs ?? 250;
    const deadline: number = Date.now() + timeout;
    let signature: string = getScreenSignature(await this.events());
    let since: number = Date.now();
    while (Date.now() < deadline && Date.now() - since < settleMs) {
      await sleep(this.pollInterval);
      const next: string = getScreenSignature(await this.events());
      if (next !== signature) {
        signature = next;
        since = Date.now();
      }
    }
    return this.snapshot();
  }

  /**
   * Waits until the screen differs from `from`, then until it is stable. Text changes are
   * detected by polling events; pixel-only changes (switch toggles, progress) are detected by
   * comparing a screenshot every `pixelCheckMs`.
   */
  public async waitForChange(
    from: ScreenSnapshot,
    options: WaitOptions & { pixelCheckMs?: number } = {},
  ): Promise<ScreenSnapshot> {
    const timeout: number = options.timeout ?? this.defaultTimeout;
    const pixelCheckMs: number = options.pixelCheckMs ?? 1_000;
    const deadline: number = Date.now() + timeout;
    let lastPixelCheck: number = Date.now();
    while (Date.now() < deadline) {
      const text: string = getScreenSignature(await this.events());
      let changed: boolean = text !== from.text;
      if (!changed && Date.now() - lastPixelCheck >= pixelCheckMs) {
        lastPixelCheck = Date.now();
        changed = !areBytesEqual(await this.screenshot(), from.png);
      }
      if (changed) {
        return this.stableSnapshot({
          timeout: Math.max(1_000, deadline - Date.now()),
        });
      }
      await sleep(this.pollInterval);
    }
    throw new SpeculosScreenError(
      `Screen did not change within ${timeout}ms`,
      from,
    );
  }

  /**
   * Waits for a screen containing the text, or matching `predicate`. The predicate is evaluated
   * against text events only (`png` is not populated while polling) to keep polling cheap.
   */
  public async waitForScreen(
    predicate: TextMatcher | ((snapshot: ScreenSnapshot) => boolean),
    options: WaitOptions = {},
  ): Promise<ScreenSnapshot> {
    const test =
      typeof predicate === 'function'
        ? predicate
        : (snapshot: Pick<ScreenSnapshot, 'events' | 'text'>): boolean =>
            snapshot.events.some((event: SpeculosScreenEvent): boolean =>
              matches(predicate, event.text),
            );
    const timeout: number = options.timeout ?? this.defaultTimeout;
    const deadline: number = Date.now() + timeout;
    let last: readonly SpeculosScreenEvent[] = [];
    while (Date.now() < deadline) {
      last = await this.events();
      const view = { events: last, text: getScreenSignature(last) };
      if (test(view as ScreenSnapshot)) {
        return this.snapshot();
      }
      await sleep(this.pollInterval);
    }
    throw new SpeculosScreenError(
      `Timed out after ${timeout}ms waiting for screen ${typeof predicate === 'function' ? 'predicate' : String(predicate)}`,
      await this.snapshot().catch((): undefined => undefined),
    );
  }

  public getByText(matcher: TextMatcher, nth: number = 0): ScreenLocator {
    return new ScreenLocator(this, matcher, nth);
  }

  /** Lists what can be interacted with on a screen: text hitboxes, icon zones or buttons. */
  public availableActions(snapshot: ScreenSnapshot): readonly ScreenAction[] {
    if (!this.isTouch) {
      return (['left', 'right', 'both'] as const).map(
        (button: HardwareButton): ScreenAction => ({ kind: 'button', button }),
      );
    }
    const fromEvents: ScreenAction[] = snapshot.events
      .filter(
        (event: SpeculosScreenEvent): boolean =>
          event.x !== undefined && event.y !== undefined,
      )
      .map((event: SpeculosScreenEvent): ScreenAction => ({
        kind: 'tap',
        source: 'event',
        label: event.text,
        rect: {
          x: event.x ?? 0,
          y: event.y ?? 0,
          w: event.w ?? 0,
          h: event.h ?? 0,
        },
      }));
    // `center` is only a swipe area, not a tap target.
    const fromZones: ScreenAction[] = Object.entries(this.layout.zones)
      .filter(([name]): boolean => name !== 'center')
      .map(([name, rect]): ScreenAction => ({
        kind: 'tap',
        source: 'zone',
        label: name,
        rect: rect as ScreenRect,
      }));
    return [...fromEvents, ...fromZones];
  }

  // ---------------------------------------------------------------- interacting

  public async press(
    button: HardwareButton,
    delaySeconds: number = 0.05,
  ): Promise<void> {
    this.observer?.onAction?.(`press ${button}`);
    await this.post(`/button/${button}`, {
      action: 'press-and-release',
      delay: delaySeconds,
    });
  }

  /** Presses a hardware button `count` times, waiting for the screen to settle in between. */
  public async pressTimes(
    button: HardwareButton,
    count: number,
  ): Promise<void> {
    for (let i: number = 0; i < count; i += 1) {
      const before: ScreenSnapshot = await this.snapshot();
      await this.press(button);
      await this.waitForChange(before).catch((): undefined => undefined);
    }
  }

  /** Navigates with the right button until `matcher` is visible (button devices). */
  public async navigateUntilText(
    matcher: TextMatcher,
    options: WaitOptions & { button?: HardwareButton; maxSteps?: number } = {},
  ): Promise<ScreenSnapshot> {
    const maxSteps: number = options.maxSteps ?? 30;
    for (let step: number = 0; step <= maxSteps; step += 1) {
      const current: ScreenSnapshot = await this.stableSnapshot();
      if (
        current.events.some((event: SpeculosScreenEvent): boolean =>
          matches(matcher, event.text),
        )
      ) {
        return current;
      }
      await this.press(options.button ?? 'right');
      await this.waitForChange(current, options).catch(
        (): undefined => undefined,
      );
    }
    throw new SpeculosScreenError(
      `Text ${String(matcher)} not reached within ${maxSteps} steps`,
      await this.snapshot(),
    );
  }

  public async tap(x: number, y: number, label?: string): Promise<void> {
    const rx: number = Math.round(x);
    const ry: number = Math.round(y);
    this.observer?.onAction?.(`tap (${rx}, ${ry})${label ? ` ${label}` : ''}`);
    await this.post('/finger', {
      x: rx,
      y: ry,
      action: 'press-and-release',
      delay: 0.1,
    });
  }

  public async tapRect(rect: ScreenRect, label?: string): Promise<void> {
    const { x, y } = rectCenter(rect);
    await this.tap(x, y, label);
  }

  public async tapZone(zone: TouchZoneName): Promise<void> {
    const rect: ScreenRect | undefined = this.layout.zones[zone];
    if (!rect) {
      throw new Error(`Zone "${zone}" is not defined for ${this.model}`);
    }
    await this.tapRect(rect, `[${zone}]`);
  }

  public async hold(
    x: number,
    y: number,
    seconds: number = 3.5,
    label?: string,
  ): Promise<void> {
    const rx: number = Math.round(x);
    const ry: number = Math.round(y);
    this.observer?.onAction?.(
      `hold (${rx}, ${ry}) ${seconds}s${label ? ` ${label}` : ''}`,
    );
    await this.post('/finger', {
      x: rx,
      y: ry,
      action: 'press-and-release',
      delay: seconds,
    });
  }

  public async swipe(
    direction: 'left' | 'right' | 'up' | 'down' = 'left',
    options: { y?: number; x?: number } = {},
  ): Promise<void> {
    const { width, height } = this.layout;
    const y: number = options.y ?? Math.round(height / 2);
    const x: number = options.x ?? Math.round(width / 2);
    const [x1, y1, x2, y2] =
      direction === 'left'
        ? [width * 0.85, y, width * 0.15, y]
        : direction === 'right'
          ? [width * 0.15, y, width * 0.85, y]
          : direction === 'up'
            ? [x, height * 0.8, x, height * 0.2]
            : [x, height * 0.2, x, height * 0.8];
    this.observer?.onAction?.(`swipe ${direction}`);
    await this.post('/finger', {
      x: Math.round(x1),
      y: Math.round(y1),
      x2: Math.round(x2),
      y2: Math.round(y2),
      action: 'press-and-release',
      delay: 0.1,
    });
  }

  /** Records the current (stable) screen through the observer, e.g. into the test report. */
  public async capture(label: string): Promise<ScreenSnapshot> {
    const snapshot: ScreenSnapshot = await this.stableSnapshot();
    await this.observer?.onCapture?.(snapshot, label);
    return snapshot;
  }

  // ---------------------------------------------------------------- review flows

  /**
   * Starts `request` (an APDU-sending call such as `wallet.signTransfer`) and drives the device
   * review with the built-in approve driver until the request settles. Every distinct screen is
   * recorded as a step.
   */
  public approve<T>(
    request: () => Promise<T>,
    options: ReviewOptions = {},
  ): Promise<ReviewResult<T>> {
    return this.review(request, 'approve', options);
  }

  /** Same as {@link approve} but rejects on the device. Resolves with the request's rejection. */
  public async reject(
    request: () => Promise<unknown>,
    options: ReviewOptions = {},
  ): Promise<ReviewResult<unknown> & { readonly error: unknown }> {
    try {
      const result: ReviewResult<unknown> = await this.review(
        request,
        'reject',
        options,
      );
      throw new SpeculosScreenError(
        `Expected the request to be rejected, but it resolved after ${result.steps.length} screens`,
      );
    } catch (error: unknown) {
      if (error instanceof ReviewRequestError) {
        return { value: undefined, steps: error.steps, error: error.cause };
      }
      throw error;
    }
  }

  public async review<T>(
    request: () => Promise<T>,
    policy: SpeculosScreenPolicy,
    options: ReviewOptions = {},
  ): Promise<ReviewResult<T>> {
    const name: string = options.name ?? policy;
    const timeout: number = options.timeout ?? 120_000;
    const stuckTimeout: number = options.stuckTimeout ?? 15_000;
    const handlers = options.handlers ?? [];
    const home: ScreenSnapshot = await this.stableSnapshot();

    let settled: boolean = false;
    let outcome:
      { ok: true; value: T } | { ok: false; error: unknown } | undefined;
    this.observer?.onAction?.(`${name}: request sent (home: ${home.text})`);
    const pending: Promise<void> = request().then(
      (value: T): void => {
        outcome = { ok: true, value };
        settled = true;
        this.observer?.onAction?.(`${name}: request resolved`);
      },
      (error: unknown): void => {
        outcome = { ok: false, error };
        settled = true;
        this.observer?.onAction?.(`${name}: request failed: ${String(error)}`);
      },
    );

    const steps: ScreenSnapshot[] = [];
    const record = async (snapshot: ScreenSnapshot): Promise<void> => {
      const last: ScreenSnapshot | undefined = steps[steps.length - 1];
      if (
        last &&
        last.text === snapshot.text &&
        areBytesEqual(last.png, snapshot.png)
      ) {
        return;
      }
      steps.push(snapshot);
      await this.observer?.onCapture?.(
        snapshot,
        `${name}/${String(steps.length).padStart(2, '0')}`,
      );
    };

    const deadline: number = Date.now() + timeout;
    let unchangedSince: number = Date.now();
    let lastSeen: ScreenSnapshot = home;

    // Wait for the review to start (the app leaves its idle screen).
    while (!settled && Date.now() < deadline) {
      const text: string = getScreenSignature(await this.events());
      if (text !== home.text) {
        this.observer?.onAction?.(`${name}: review started (${text})`);
        break;
      }
      await sleep(this.pollInterval);
    }

    while (!settled && Date.now() < deadline) {
      const current: ScreenSnapshot = await this.stableSnapshot({
        timeout: 2_000,
      });
      if (settled) {
        break;
      }
      await record(current);

      if (
        current.text !== lastSeen.text ||
        !areBytesEqual(current.png, lastSeen.png)
      ) {
        unchangedSince = Date.now();
        lastSeen = current;
      } else if (Date.now() - unchangedSince > stuckTimeout) {
        throw new SpeculosScreenError(
          `[${this.model}] ${policy} driver stuck on the same screen for ${stuckTimeout}ms (no handler matched)`,
          current,
        );
      }

      let handled: boolean = false;
      for (const handler of handlers) {
        if (await handler(current, this)) {
          handled = true;
          break;
        }
      }
      if (!handled) {
        this.observer?.onAction?.(`auto-${policy}`);
        const settleMs: number = await driveSpeculosScreenStep(
          this.url,
          this.model,
          current.events,
          policy,
        );
        handled = settleMs > 0;
      }
      if (handled) {
        await this.waitForChange(current, { timeout: 5_000 }).catch(
          (): undefined => undefined,
        );
      } else {
        await sleep(150);
      }
    }

    if (!settled) {
      const snapshot: ScreenSnapshot = await this.snapshot();
      throw new SpeculosScreenError(
        `[${this.model}] ${policy} flow "${name}" did not finish within ${timeout}ms (${formatScreenEvents(snapshot.events)})`,
        snapshot,
      );
    }
    await pending;

    // Record the final status screen ("Transaction signed", "Address verified", ...).
    await record(await this.stableSnapshot({ timeout: 2_000 }));

    if (outcome && !outcome.ok) {
      throw new ReviewRequestError(outcome.error, steps);
    }
    return { value: (outcome as { ok: true; value: T }).value, steps };
  }

  // ---------------------------------------------------------------- internals

  private async post(path: string, body: unknown): Promise<void> {
    const res: Response = await fetch(`${this.url}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(
        `Speculos ${path} returned HTTP ${res.status}: ${await res.text()}`,
      );
    }
    await res.arrayBuffer().catch((): undefined => undefined);
  }
}

/** The request driven by a review rejected; carries the recorded screens. */
export class ReviewRequestError extends Error {
  public override readonly cause: unknown;
  public readonly steps: readonly ScreenSnapshot[];

  constructor(cause: unknown, steps: readonly ScreenSnapshot[]) {
    super(
      `Request rejected during device review: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    this.name = 'ReviewRequestError';
    this.cause = cause;
    this.steps = steps;
  }
}
