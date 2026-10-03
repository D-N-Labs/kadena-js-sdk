export function textPayload(txt: string): Uint8Array {
  const bytes: Uint8Array = new TextEncoder().encode(txt);
  const out: Uint8Array = new Uint8Array(1 + bytes.length);
  out[0] = bytes.length;
  out.set(bytes, 1);
  return out;
}
