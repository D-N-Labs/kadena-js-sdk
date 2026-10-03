export function concatBuffers(buffers: readonly Uint8Array[]): Uint8Array {
  const total: number = buffers.reduce(
    (acc: number, b: Uint8Array) => acc + b.length,
    0,
  );
  const out: Uint8Array = new Uint8Array(total);
  let offset: number = 0;
  for (const b of buffers) {
    out.set(b, offset);
    offset += b.length;
  }
  return out;
}
