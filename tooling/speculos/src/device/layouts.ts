import { DeviceModelId } from '@ledgerhq/device-management-kit';
import { isTouchDeviceModel } from '../container/speculos.utils';

export interface ScreenRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * Named, non-text touch targets. Speculos only reports text events, so icons (settings gear,
 * back arrow, page navigation chevrons) and the hold-to-sign area need fixed coordinates.
 */
export type TouchZoneName =
  | 'settings'
  | 'back'
  | 'navNext'
  | 'footerLeft'
  | 'footerRight'
  | 'holdToSign'
  | 'center';

export interface SpeculosDeviceLayout {
  readonly model: DeviceModelId;
  readonly width: number;
  readonly height: number;
  readonly input: 'buttons' | 'touch';
  readonly zones: Readonly<Partial<Record<TouchZoneName, ScreenRect>>>;
}

function box(cx: number, cy: number, w: number, h: number): ScreenRect {
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/**
 * Screen geometry per device. Touch zones match the coordinates used by the screen driver in
 * `containers/speculosScreen.utils.ts` and `containers/speculosSettings.utils.ts`.
 */
export const SPECULOS_LAYOUTS: Readonly<
  Record<DeviceModelId, SpeculosDeviceLayout>
> = {
  [DeviceModelId.NANO_S]: {
    model: DeviceModelId.NANO_S,
    width: 128,
    height: 64,
    input: 'buttons',
    zones: {},
  },
  [DeviceModelId.NANO_SP]: {
    model: DeviceModelId.NANO_SP,
    width: 128,
    height: 64,
    input: 'buttons',
    zones: {},
  },
  [DeviceModelId.NANO_X]: {
    model: DeviceModelId.NANO_X,
    width: 128,
    height: 64,
    input: 'buttons',
    zones: {},
  },
  [DeviceModelId.APEX]: {
    model: DeviceModelId.APEX,
    width: 300,
    height: 400,
    input: 'touch',
    zones: {
      settings: box(248, 48, 44, 44),
      back: box(24, 35, 40, 40),
      navNext: box(262, 368, 60, 50),
      footerLeft: box(55, 368, 100, 50),
      footerRight: box(225, 368, 150, 50),
      holdToSign: box(150, 320, 200, 50),
      center: box(150, 200, 300, 160),
    },
  },
  [DeviceModelId.STAX]: {
    model: DeviceModelId.STAX,
    width: 400,
    height: 672,
    input: 'touch',
    zones: {
      settings: box(365, 35, 56, 56),
      back: box(34, 35, 56, 56),
      navNext: box(350, 620, 80, 70),
      footerLeft: box(70, 620, 140, 70),
      footerRight: box(300, 620, 200, 70),
      holdToSign: box(200, 480, 260, 70),
      center: box(200, 336, 400, 260),
    },
  },
  [DeviceModelId.FLEX]: {
    model: DeviceModelId.FLEX,
    width: 480,
    height: 600,
    input: 'touch',
    zones: {
      settings: box(445, 35, 56, 56),
      back: box(34, 35, 56, 56),
      navNext: box(420, 556, 90, 70),
      footerLeft: box(80, 556, 160, 70),
      footerRight: box(360, 556, 240, 70),
      holdToSign: box(240, 480, 300, 70),
      center: box(240, 300, 480, 240),
    },
  },
} as Record<DeviceModelId, SpeculosDeviceLayout>;

export function getSpeculosLayout(model: DeviceModelId): SpeculosDeviceLayout {
  const layout: SpeculosDeviceLayout | undefined = SPECULOS_LAYOUTS[model];
  if (layout) {
    return layout;
  }
  return {
    model,
    width: isTouchDeviceModel(model) ? 400 : 128,
    height: isTouchDeviceModel(model) ? 672 : 64,
    input: isTouchDeviceModel(model) ? 'touch' : 'buttons',
    zones: {},
  };
}

export function rectCenter(rect: ScreenRect): { x: number; y: number } {
  return {
    x: Math.round(rect.x + rect.w / 2),
    y: Math.round(rect.y + rect.h / 2),
  };
}
