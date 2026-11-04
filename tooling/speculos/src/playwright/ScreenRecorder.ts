import { expect, type Page, type TestInfo } from '@playwright/test';
import type {
  ScreenObserver,
  ScreenSnapshot,
  SpeculosDevice,
} from '../device/SpeculosDevice';
import { renderAnnotatedScreen, renderFlowStrip } from './annotate';

export interface ScreenRecorderOptions {
  /** Compare every captured screen against a golden PNG (`--update-snapshots` to (re)write). */
  readonly golden: boolean;
  /** Attach an annotated (hitbox overlay) image per step next to the raw screenshot. */
  readonly annotate: boolean;
}

interface RecordedStep {
  readonly label: string;
  readonly snapshot: ScreenSnapshot;
  readonly actionsBefore: readonly string[];
}

/**
 * Records device screens into the Playwright report: raw PNG, annotated PNG (hitboxes and
 * coordinates), events JSON, an action log and a per-flow overview strip.
 */
export class ScreenRecorder implements ScreenObserver {
  private readonly steps: RecordedStep[] = [];
  private readonly log: string[] = [];
  private pendingActions: string[] = [];

  constructor(
    private readonly testInfo: TestInfo,
    private readonly page: Page,
    private readonly device: SpeculosDevice,
    private readonly options: ScreenRecorderOptions,
  ) {}

  public onAction(description: string): void {
    this.trace(description);
    this.pendingActions.push(description);
  }

  public async onCapture(
    snapshot: ScreenSnapshot,
    label: string,
  ): Promise<void> {
    const step: RecordedStep = {
      label,
      snapshot,
      actionsBefore: this.pendingActions,
    };
    this.pendingActions = [];
    this.steps.push(step);
    this.trace(`capture ${label}: ${snapshot.text || '<empty>'}`);

    await this.testInfo.attach(`${label}.png`, {
      body: snapshot.png,
      contentType: 'image/png',
    });
    if (this.options.annotate) {
      const annotated: Buffer = await renderAnnotatedScreen(
        this.page,
        snapshot,
        this.device.layout,
        this.device.availableActions(snapshot),
        label,
      );
      await this.testInfo.attach(`${label} (annotated).png`, {
        body: annotated,
        contentType: 'image/png',
      });
    }
    await this.testInfo.attach(`${label}.events.json`, {
      body: JSON.stringify(
        { actionsBefore: step.actionsBefore, events: snapshot.events },
        null,
        2,
      ),
      contentType: 'application/json',
    });

    if (this.options.golden) {
      expect
        .soft(snapshot.png, `golden screen ${label}`)
        .toMatchSnapshot([
          ...label.split('/').slice(0, -1),
          `${label.split('/').pop()}.png`,
        ]);
    }
  }

  private trace(line: string): void {
    const entry: string = `${new Date().toISOString()}  ${line}`;
    this.log.push(entry);
    if (process.env.SPECULOS_DEBUG === '1') {
      // eslint-disable-next-line no-console
      console.log(`[speculos ${this.device.model}] ${entry}`);
    }
  }

  /** Attaches the action log and one overview strip per recorded flow. */
  public async finish(): Promise<void> {
    if (this.log.length > 0) {
      await this.testInfo.attach('device-actions.log', {
        body: this.log.join('\n'),
        contentType: 'text/plain',
      });
    }
    const flows: Map<string, RecordedStep[]> = new Map();
    for (const step of this.steps) {
      const parts: string[] = step.label.split('/');
      if (parts.length < 2) {
        continue;
      }
      const flow: string = parts.slice(0, -1).join('/');
      flows.set(flow, [...(flows.get(flow) ?? []), step]);
    }
    for (const [flow, steps] of flows) {
      if (steps.length < 2) {
        continue;
      }
      const strip: Buffer = await renderFlowStrip(
        this.page,
        steps,
        this.device.layout,
      );
      await this.testInfo.attach(`${flow} (flow).png`, {
        body: strip,
        contentType: 'image/png',
      });
    }
  }
}
