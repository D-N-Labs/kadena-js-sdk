import { MAX_HARDENED_INDEX } from '@dn-labs/wallet-sdk';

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
