import { hexToBin } from '@dn-labs/kadena-utils/crypto';

export type ClassifiedSignPayload =
  | { readonly kind: 'hash'; readonly bytes: Uint8Array }
  | { readonly kind: 'transaction'; readonly bytes: Uint8Array };

export function classifySignPayload(
  payload: Uint8Array | string,
): ClassifiedSignPayload {
  if (typeof payload === 'string') {
    if (payload.length === 64 && /^[0-9a-fA-F]+$/.test(payload)) {
      return {
        kind: 'hash',
        bytes: hexToBin(payload),
      };
    }
    return {
      kind: 'transaction',
      bytes: new TextEncoder().encode(payload),
    };
  }

  if (payload.length === 32) {
    return {
      kind: 'hash',
      bytes: payload,
    };
  }

  return {
    kind: 'transaction',
    bytes: payload,
  };
}

export function textPayload(txt: string): Uint8Array {
  const bytes: Uint8Array = new TextEncoder().encode(txt);
  if (bytes.length > 255) {
    throw new Error(
      `Text payload length (${bytes.length} bytes) exceeds maximum allowed length of 255 bytes.`,
    );
  }
  const out: Uint8Array = new Uint8Array(1 + bytes.length);
  out[0] = bytes.length;
  out.set(bytes, 1);
  return out;
}
