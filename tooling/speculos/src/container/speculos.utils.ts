import { DeviceModelId } from '@ledgerhq/device-management-kit';
import process from 'node:process';

export const ALL_SPECULOS_MODELS: readonly DeviceModelId[] = [
  DeviceModelId.NANO_S,
  DeviceModelId.NANO_SP,
  DeviceModelId.NANO_X,
  DeviceModelId.STAX,
  DeviceModelId.FLEX,
  DeviceModelId.APEX,
];

export const DEFAULT_SPECULOS_IMAGE_REPO = 'ghcr.io/d-n-labs/kadena-speculos';

export const DEFAULT_SPECULOS_VERSION = 'v2.0.0';

export function parseSpeculosDeviceModel(
  value: string,
): DeviceModelId | undefined {
  switch (value.trim().toLowerCase()) {
    case 'nanos':
      return DeviceModelId.NANO_S;
    case 'nanosp':
      return DeviceModelId.NANO_SP;
    case 'nanox':
      return DeviceModelId.NANO_X;
    case 'stax':
      return DeviceModelId.STAX;
    case 'flex':
      return DeviceModelId.FLEX;
    case 'apex_p':
    case 'apexp':
      return DeviceModelId.APEX;
    default:
      return undefined;
  }
}

export function isTouchDeviceModel(model: DeviceModelId): boolean {
  return (
    model === DeviceModelId.STAX ||
    model === DeviceModelId.FLEX ||
    model === DeviceModelId.APEX
  );
}

export function normalizeSpeculosVersion(version: string): string {
  const trimmed: string = version.trim();
  if (!trimmed) {
    return DEFAULT_SPECULOS_VERSION;
  }
  if (/^legacy-/i.test(trimmed)) {
    const rest: string = trimmed.slice('legacy-'.length);
    const normalizedRest: string =
      rest.startsWith('v') || rest.startsWith('V')
        ? `v${rest.slice(1)}`
        : `v${rest}`;
    return `legacy-${normalizedRest}`;
  }
  return trimmed.startsWith('v') || trimmed.startsWith('V')
    ? `v${trimmed.slice(1)}`
    : `v${trimmed}`;
}

export function resolveSpeculosImage(options?: {
  readonly image?: string;
  readonly imageRepo?: string;
  readonly version?: string;
  readonly model?: DeviceModelId;
}): string {
  if (options?.image) {
    return options.image;
  }

  if (process.env.SPECULOS_IMAGE) {
    return process.env.SPECULOS_IMAGE;
  }

  const repo: string = (
    options?.imageRepo ??
    process.env.SPECULOS_IMAGE_REPO ??
    DEFAULT_SPECULOS_IMAGE_REPO
  ).toLowerCase();
  const version: string = normalizeSpeculosVersion(
    options?.version ??
      process.env.SPECULOS_VERSION ??
      DEFAULT_SPECULOS_VERSION,
  );
  const model: DeviceModelId = options?.model ?? DeviceModelId.NANO_SP;

  return `${repo}:${version}-${model.toLocaleLowerCase()}`;
}

export function toSpeculosCliModel(model: DeviceModelId): string {
  switch (model) {
    case DeviceModelId.NANO_S:
      return 'nanosp';
    case DeviceModelId.APEX:
      return 'apex_p';
    default:
      return model.toLocaleLowerCase();
  }
}
