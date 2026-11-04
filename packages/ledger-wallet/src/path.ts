import {
  CoinType,
  KADENA_KIP0026_PATH_REGEX,
  MAX_HARDENED_INDEX,
} from '@dn-labs/wallet-sdk';

export function buildKadenaPath(index: number): string {
  if (index < 0 || !Number.isInteger(index) || index > MAX_HARDENED_INDEX) {
    throw new Error(
      `Invalid child index: ${index}. Must be integer between 0 and ${MAX_HARDENED_INDEX}.`,
    );
  }
  return `m/44'/${CoinType.Kadena.toString()}'/${index}'`;
}

export function validateKadenaPath(path: string): boolean {
  const match: RegExpExecArray | null = KADENA_KIP0026_PATH_REGEX.exec(path);
  if (!match) {
    return false;
  }
  const index: number = Number(match[1]);
  return (
    Number.isSafeInteger(index) &&
    index >= 0 &&
    index <= MAX_HARDENED_INDEX &&
    match[1] === index.toString()
  );
}

export function resolveKadenaDerivationPath(
  options?: string | { readonly index?: number; readonly path?: string },
): { readonly index: number; readonly path: string } {
  if (typeof options === 'string') {
    if (!validateKadenaPath(options)) {
      throw new Error(
        `Invalid Kadena derivation path: "${options}". Expected format: m/44'/626'/<index>'.`,
      );
    }
    const match: RegExpExecArray | null =
      KADENA_KIP0026_PATH_REGEX.exec(options);
    return {
      index: Number(match?.[1] ?? 0),
      path: options,
    };
  }

  if (options?.path !== undefined) {
    if (!validateKadenaPath(options.path)) {
      throw new Error(
        `Invalid Kadena derivation path: "${options.path}". Expected format: m/44'/626'/<index>'.`,
      );
    }
    const match: RegExpExecArray | null = KADENA_KIP0026_PATH_REGEX.exec(
      options.path,
    );
    return {
      index: options.index ?? Number(match?.[1] ?? 0),
      path: options.path,
    };
  }

  const index: number = options?.index ?? 0;
  return {
    index,
    path: buildKadenaPath(index),
  };
}

export function serializeBip32Path(path: string): Uint8Array {
  const normalized: string = path.trim();
  const cleaned: string = normalized.startsWith('m/')
    ? normalized.slice(2)
    : normalized;

  if (!cleaned) {
    throw new Error(
      `Invalid BIP-32 derivation path: "${path}". Path cannot be empty.`,
    );
  }

  const segments: string[] = cleaned.split('/');
  if (segments.length === 0 || segments.length > 10) {
    throw new Error(
      `Invalid BIP-32 derivation path length (${segments.length} segments). Expected 1 to 10.`,
    );
  }

  const buffer: Uint8Array = new Uint8Array(1 + segments.length * 4);
  buffer[0] = segments.length;
  const view: DataView = new DataView(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength,
  );

  for (let i = 0; i < segments.length; i++) {
    const segment: string = segments[i]!;
    const isHardened: boolean =
      segment.endsWith("'") || segment.endsWith('h') || segment.endsWith('H');
    const rawNumberStr: string = isHardened ? segment.slice(0, -1) : segment;

    if (!/^\d+$/.test(rawNumberStr)) {
      throw new Error(
        `Invalid BIP-32 path segment: "${segment}" in path "${path}".`,
      );
    }

    const index: number = Number(rawNumberStr);
    if (
      !Number.isSafeInteger(index) ||
      index < 0 ||
      index > MAX_HARDENED_INDEX
    ) {
      throw new Error(
        `Index out of range in path segment: "${segment}". Max is ${MAX_HARDENED_INDEX}.`,
      );
    }

    const value: number = isHardened ? (index | 0x80000000) >>> 0 : index >>> 0;
    view.setUint32(1 + i * 4, value, true); // little-endian (UInt32LE) as expected by Kadena Ledger app
  }

  return buffer;
}
