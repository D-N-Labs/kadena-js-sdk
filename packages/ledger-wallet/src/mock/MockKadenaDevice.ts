import { hashBin } from '@dn-labs/kadena-utils/crypto';
import { ed25519 } from '@noble/curves/ed25519.js';
import {
  CLA_KADENA,
  INS_GET_PUBLIC_KEY,
  INS_GET_VERSION,
  INS_PROMPT_PUBLIC_KEY,
  INS_SIGN_HASH,
  INS_SIGN_TRANSFER_TX,
  INS_SIGN_TX,
  P1_LAST_CHUNK,
  SW_BAD_PARAM,
  SW_CLA_NOT_SUPPORTED,
  SW_DEVICE_LOCKED,
  SW_INS_NOT_SUPPORTED,
  SW_OK,
  SW_USER_REJECTED,
} from '../constants';

export interface ApduExchangeRecord {
  readonly cla: number;
  readonly ins: number;
  readonly p1: number;
  readonly p2: number;
  readonly data?: Uint8Array;
  readonly response: Uint8Array;
}

export class MockKadenaDevice {
  public simulateUserRejection: boolean = false;
  public simulateDeviceLocked: boolean = false;
  public simulateAppNotOpen: boolean = false;
  public simulateCustomStatusCode?: number;
  public returnLengthPrefixedPublicKey: boolean = true;

  public version: { major: number; minor: number; patch: number } = {
    major: 1,
    minor: 2,
    patch: 0,
  };
  public readonly history: ApduExchangeRecord[] = [];

  readonly #privateKeyByPath: Map<string, Uint8Array> = new Map();
  readonly #chunkBuffer: Map<number, Uint8Array> = new Map();

  private getOrCreatePrivateKey(pathKey: string): Uint8Array {
    let privKey: Uint8Array | undefined = this.#privateKeyByPath.get(pathKey);
    if (!privKey) {
      const enc: Uint8Array = new TextEncoder().encode(
        `kadena-ledger-mock-seed-${pathKey}`,
      );
      privKey = new Uint8Array(32);
      for (let j: number = 0; j < enc.length; j++) {
        const byte: number = enc[j]!;
        privKey[j % 32] = (privKey[j % 32]! + byte * 31 + (j + 1) * 17) & 0xff;
      }
      this.#privateKeyByPath.set(pathKey, privKey);
    }
    return privKey;
  }

  public getPublicKeyForPath(pathKey: string): Uint8Array {
    const privKey: Uint8Array = this.getOrCreatePrivateKey(pathKey);
    return ed25519.getPublicKey(privKey);
  }

  public handleApdu(apdu: Uint8Array): Uint8Array {
    if (apdu.length < 4) {
      return this.encodeResponse(new Uint8Array(0), SW_BAD_PARAM);
    }

    const cla: number = apdu[0]!;
    const ins: number = apdu[1]!;
    const p1: number = apdu[2]!;
    const p2: number = apdu[3]!;
    let data: Uint8Array | undefined;

    if (apdu.length > 5) {
      const lc: number = apdu[4]!;
      data = apdu.subarray(5, 5 + lc);
    }

    const response: Uint8Array = this._processApdu(cla, ins, p1, p2, data);
    this.history.push({ cla, ins, p1, p2, data, response });
    return response;
  }

  private _processApdu(
    cla: number,
    ins: number,
    p1: number,
    _p2: number,
    data?: Uint8Array,
  ): Uint8Array {
    if (this.simulateCustomStatusCode !== undefined) {
      return this.encodeResponse(
        new Uint8Array(0),
        this.simulateCustomStatusCode,
      );
    }

    if (this.simulateAppNotOpen) {
      return this.encodeResponse(new Uint8Array(0), SW_CLA_NOT_SUPPORTED);
    }

    if (this.simulateDeviceLocked) {
      return this.encodeResponse(new Uint8Array(0), SW_DEVICE_LOCKED);
    }

    if (this.simulateUserRejection) {
      return this.encodeResponse(new Uint8Array(0), SW_USER_REJECTED);
    }

    // Standard Ledger BOLOS CLA (0xB0) - GetAppAndVersionCommand (INS 0x01)
    if (cla === 0xb0 && ins === 0x01) {
      const appName: Uint8Array = new TextEncoder().encode('Kadena');
      const versionStr: Uint8Array = new TextEncoder().encode(
        `${this.version.major}.${this.version.minor}.${this.version.patch}`,
      );
      const res: Uint8Array = new Uint8Array(
        1 + 1 + appName.length + 1 + versionStr.length + 1,
      );
      res[0] = 0x01;
      res[1] = appName.length;
      res.set(appName, 2);
      res[2 + appName.length] = versionStr.length;
      res.set(versionStr, 3 + appName.length);
      res[3 + appName.length + versionStr.length] = 0x00;
      return this.encodeResponse(res, SW_OK);
    }

    if (cla !== CLA_KADENA) {
      return this.encodeResponse(new Uint8Array(0), SW_CLA_NOT_SUPPORTED);
    }

    // Accumulate chunks if multi-part
    let payload: Uint8Array | undefined = data;
    const isChunkable: boolean =
      ins === INS_SIGN_TX || ins === INS_SIGN_TRANSFER_TX;

    if (isChunkable && data) {
      const existing: Uint8Array =
        this.#chunkBuffer.get(ins) ?? new Uint8Array(0);
      const combined: Uint8Array = new Uint8Array(
        existing.length + data.length,
      );
      combined.set(existing, 0);
      combined.set(data, existing.length);

      const isComplete: boolean =
        p1 === P1_LAST_CHUNK ||
        (ins === INS_SIGN_TRANSFER_TX
          ? this.isTransferPayloadComplete(combined)
          : this.isTxPayloadComplete(combined));

      if (!isComplete) {
        this.#chunkBuffer.set(ins, combined);
        return this.encodeResponse(new Uint8Array(0), SW_OK);
      }

      payload = combined;
      this.#chunkBuffer.delete(ins);
    }

    switch (ins) {
      case INS_GET_VERSION: {
        const res: Uint8Array = new Uint8Array([
          this.version.major,
          this.version.minor,
          this.version.patch,
        ]);
        return this.encodeResponse(res, SW_OK);
      }

      case INS_PROMPT_PUBLIC_KEY:
      case INS_GET_PUBLIC_KEY: {
        if (!payload || payload.length < 5) {
          return this.encodeResponse(new Uint8Array(0), SW_BAD_PARAM);
        }
        const pathKey: string = this.parsePathKey(payload);
        const pubKey: Uint8Array = this.getPublicKeyForPath(pathKey);

        if (this.returnLengthPrefixedPublicKey) {
          const hexPub: string = Array.from(pubKey)
            .map((b: number): string => b.toString(16).padStart(2, '0'))
            .join('');
          const address: Uint8Array = new TextEncoder().encode(`k:${hexPub}`);
          const res: Uint8Array = new Uint8Array(
            1 + pubKey.length + 1 + address.length,
          );
          res[0] = pubKey.length;
          res.set(pubKey, 1);
          res[1 + pubKey.length] = address.length;
          res.set(address, 2 + pubKey.length);
          return this.encodeResponse(res, SW_OK);
        }

        return this.encodeResponse(pubKey, SW_OK);
      }

      case INS_SIGN_HASH: {
        if (!payload || payload.length < 32 + 5) {
          return this.encodeResponse(new Uint8Array(0), SW_BAD_PARAM);
        }
        const hashBytes: Uint8Array = payload.subarray(0, 32);
        const pathBuffer: Uint8Array = payload.subarray(32);
        const pathKey: string = this.parsePathKey(pathBuffer);

        const privKey: Uint8Array = this.getOrCreatePrivateKey(pathKey);
        const signature: Uint8Array = ed25519.sign(hashBytes, privKey);
        return this.encodeResponse(signature, SW_OK);
      }

      case INS_SIGN_TX: {
        if (!payload || payload.length < 9) {
          return this.encodeResponse(new Uint8Array(0), SW_BAD_PARAM);
        }
        const txLen: number = new DataView(
          payload.buffer,
          payload.byteOffset,
          payload.byteLength,
        ).getUint32(0, true);
        const txBytes: Uint8Array = payload.subarray(4, 4 + txLen);
        const pathBuffer: Uint8Array = payload.subarray(4 + txLen);
        const pathKey: string = this.parsePathKey(pathBuffer);

        const privKey: Uint8Array = this.getOrCreatePrivateKey(pathKey);
        const hash: Uint8Array = hashBin(txBytes);
        const signature: Uint8Array = ed25519.sign(hash, privKey);
        return this.encodeResponse(signature, SW_OK);
      }

      case INS_SIGN_TRANSFER_TX: {
        if (!payload || payload.length < 5) {
          return this.encodeResponse(new Uint8Array(0), SW_BAD_PARAM);
        }
        const numSegments: number = payload[0]!;
        const pathLen: number = 1 + numSegments * 4;
        const pathKey: string = this.parsePathKey(payload.subarray(0, pathLen));
        const privKey: Uint8Array = this.getOrCreatePrivateKey(pathKey);
        const pubKey: Uint8Array = ed25519.getPublicKey(privKey);

        const transferData: Uint8Array = payload.subarray(pathLen);
        const signature: Uint8Array = ed25519.sign(transferData, privKey);
        const res: Uint8Array = new Uint8Array(64 + 32);
        res.set(signature, 0);
        res.set(pubKey, 64);
        return this.encodeResponse(res, SW_OK);
      }

      default:
        return this.encodeResponse(new Uint8Array(0), SW_INS_NOT_SUPPORTED);
    }
  }

  private parsePathKey(data: Uint8Array): string {
    const numSegments: number = data[0]!;
    const parts: string[] = ['m'];
    for (let i: number = 0; i < numSegments; i++) {
      const offset: number = 1 + i * 4;
      const val: number =
        (data[offset]! |
          (data[offset + 1]! << 8) |
          (data[offset + 2]! << 16) |
          (data[offset + 3]! << 24)) >>>
        0;
      const isHardened: boolean = (val & 0x80000000) !== 0;
      const idx: number = val & 0x7fffffff;
      parts.push(`${idx}${isHardened ? "'" : ''}`);
    }
    return parts.join('/');
  }

  private isTransferPayloadComplete(buf: Uint8Array): boolean {
    if (buf.length < 5) return false;
    const numSegments: number = buf[0]!;
    let offset: number = 1 + numSegments * 4;
    if (buf.length <= offset) return false;
    offset += 1; // txType

    // 12 text fields
    for (let i: number = 0; i < 12; i++) {
      if (offset >= buf.length) return false;
      const len: number = buf[offset]!;
      offset += 1 + len;
    }
    return offset <= buf.length;
  }

  private isTxPayloadComplete(buf: Uint8Array): boolean {
    if (buf.length < 4) return false;
    const txLen: number = new DataView(
      buf.buffer,
      buf.byteOffset,
      buf.byteLength,
    ).getUint32(0, true);
    const pathOffset: number = 4 + txLen;
    if (buf.length < pathOffset + 1) return false;
    const numSegments: number = buf[pathOffset]!;
    const expectedTotal: number = pathOffset + 1 + numSegments * 4;
    return buf.length >= expectedTotal;
  }

  private encodeResponse(data: Uint8Array, statusCode: number): Uint8Array {
    const out: Uint8Array = new Uint8Array(data.length + 2);
    out.set(data, 0);
    out[data.length] = (statusCode >> 8) & 0xff;
    out[data.length + 1] = statusCode & 0xff;
    return out;
  }

  public reset(): void {
    this.history.length = 0;
    this.#chunkBuffer.clear();
    this.simulateUserRejection = false;
    this.simulateDeviceLocked = false;
    this.simulateAppNotOpen = false;
    this.simulateCustomStatusCode = undefined;
  }
}
