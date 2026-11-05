import process from 'node:process';

export const SPECULOS_PROJECTS = [
  'nanosp',
  'nanox',
  'stax',
  'flex',
  'apexp',
] as const;

export type SpeculosProjectName = (typeof SPECULOS_PROJECTS)[number];

export function speculosProjects(): Array<{
  name: SpeculosProjectName;
  use: { speculosModel: SpeculosProjectName };
}> {
  const selected: readonly string[] = process.env.SPECULOS_DEVICE
    ? process.env.SPECULOS_DEVICE.split(',').map((d: string): string =>
        d.trim().toLowerCase(),
      )
    : SPECULOS_PROJECTS;
  return SPECULOS_PROJECTS.filter((device: SpeculosProjectName): boolean =>
    selected.includes(device),
  ).map((device: SpeculosProjectName) => ({
    name: device,
    use: { speculosModel: device },
  }));
}

export function registerSpeculosWorkerHooks(
  extraNodeOptions: readonly string[] = [],
): void {
  const hooks: string = `--import=${import.meta.resolve('@dn-labs-dev/speculos/register')}`;
  const current: string = process.env.NODE_OPTIONS ?? '';
  const missing: string[] = [hooks, ...extraNodeOptions].filter(
    (flag: string): boolean => !current.includes(flag),
  );
  if (missing.length > 0) {
    process.env.NODE_OPTIONS = `${current} ${missing.join(' ')}`.trim();
  }
}
