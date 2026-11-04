import process from 'node:process';

/** Speculos models that have a Playwright project: one per device, named after the image suffix. */
export const SPECULOS_PROJECTS = [
  'nanosp',
  'nanox',
  'stax',
  'flex',
  'apexp',
] as const;

export type SpeculosProjectName = (typeof SPECULOS_PROJECTS)[number];

/**
 * One Playwright project per device, filtered by `SPECULOS_DEVICE` (comma list) when it is set.
 * Each project runs in its own worker with its own Speculos container.
 */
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

/**
 * Makes Playwright workers (forked processes) load the Node resolve hooks for the @ledgerhq ESM
 * builds, plus any extra Node flags. Call it at the top of `playwright.config.ts` after
 * `import '@dn-labs-dev/speculos/register'`.
 */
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
