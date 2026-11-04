import type { Page } from '@playwright/test';
import type { ScreenAction, ScreenSnapshot } from '../device/SpeculosDevice';
import type { SpeculosDeviceLayout } from '../device/layouts';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function scaleFor(width: number): number {
  return width <= 160 ? 4 : width <= 320 ? 2 : 1.5;
}

const STYLE: string = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 12px; background: #0d1117; color: #e6edf3;
         font: 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  .wrap { display: inline-flex; gap: 16px; align-items: flex-start; }
  .screen { position: relative; border: 2px solid #30363d; background: #000; }
  .screen img { display: block; width: 100%; height: 100%; image-rendering: pixelated; }
  .hit { position: absolute; border: 1px solid #58a6ff; background: rgba(56,139,253,.12); }
  .hit.zone { border: 1px dashed rgba(240,136,62,.8); background: transparent; }
  .tag { position: absolute; top: -1px; left: -1px; transform: translateY(-100%);
         background: #1f6feb; color: #fff; font-size: 10px; line-height: 12px; padding: 0 3px; }
  .zone .tag { background: rgba(189,86,29,.85); top: auto; bottom: -1px; transform: translateY(100%); }
  table { border-collapse: collapse; }
  th, td { text-align: left; padding: 3px 8px; border-bottom: 1px solid #21262d; white-space: nowrap; }
  th { color: #8b949e; font-weight: 500; }
  .title { color: #79c0ff; margin-bottom: 6px; }
  .grid { display: flex; flex-wrap: wrap; gap: 12px; max-width: 1800px; }
  .cell { display: flex; flex-direction: column; gap: 4px; }
`;

function screenHtml(
  snapshot: ScreenSnapshot,
  layout: SpeculosDeviceLayout,
  actions: readonly ScreenAction[],
  scale: number,
): string {
  const src: string = `data:image/png;base64,${snapshot.png.toString('base64')}`;
  const boxes: string = actions
    .map((action: ScreenAction, index: number): string => {
      if (action.kind !== 'tap') {
        return '';
      }
      const { x, y, w, h } = action.rect;
      const tag: string =
        action.source === 'event' ? String(index + 1) : action.label;
      return `<div class="hit ${action.source}" style="left:${x * scale}px;top:${y * scale}px;width:${Math.max(w, 2) * scale}px;height:${Math.max(h, 2) * scale}px"><span class="tag">${escapeHtml(tag)}</span></div>`;
    })
    .join('');
  return `<div class="screen" style="width:${layout.width * scale + 4}px;height:${layout.height * scale + 4}px"><img src="${src}"/>${boxes}</div>`;
}

/**
 * Renders a screenshot with every event hitbox (blue, numbered) and layout zone (orange)
 * drawn on top, plus a legend with text and coordinates.
 */
export async function renderAnnotatedScreen(
  page: Page,
  snapshot: ScreenSnapshot,
  layout: SpeculosDeviceLayout,
  actions: readonly ScreenAction[],
  title: string,
): Promise<Buffer> {
  const scale: number = scaleFor(layout.width);
  const rows: string = snapshot.events
    .map(
      (event, index: number): string =>
        `<tr><td>${index + 1}</td><td>${escapeHtml(event.text)}</td><td>(${event.x ?? '?'}, ${event.y ?? '?'})</td><td>${event.w ?? '?'}×${event.h ?? '?'}</td></tr>`,
    )
    .join('');
  const buttons: string = actions
    .filter((action: ScreenAction): boolean => action.kind === 'button')
    .map((action: ScreenAction): string =>
      action.kind === 'button' ? action.button : '',
    )
    .join(' · ');
  await page.setContent(
    `<style>${STYLE}</style><div class="wrap" id="root">${screenHtml(snapshot, layout, actions, scale)}
     <div><div class="title">${escapeHtml(title)} — ${layout.model} ${layout.width}×${layout.height}</div>
     <table><tr><th>#</th><th>text</th><th>x, y</th><th>w×h</th></tr>${rows || '<tr><td colspan="4">&lt;no text events&gt;</td></tr>'}</table>
     ${buttons ? `<div class="title" style="margin-top:8px">buttons: ${buttons}</div>` : ''}</div></div>`,
  );
  return page.locator('#root').screenshot();
}

/** Renders all steps of a flow side by side as one overview image. */
export async function renderFlowStrip(
  page: Page,
  steps: ReadonlyArray<{
    readonly label: string;
    readonly snapshot: ScreenSnapshot;
  }>,
  layout: SpeculosDeviceLayout,
): Promise<Buffer> {
  const scale: number =
    scaleFor(layout.width) / (layout.width <= 160 ? 2 : 1.5);
  const cells: string = steps
    .map(
      ({ label, snapshot }): string =>
        `<div class="cell"><div class="title">${escapeHtml(label)}</div>${screenHtml(snapshot, layout, [], scale)}</div>`,
    )
    .join('');
  await page.setContent(
    `<style>${STYLE}</style><div class="grid" id="root">${cells}</div>`,
  );
  return page.locator('#root').screenshot();
}
