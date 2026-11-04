import { ApduResponse } from '@ledgerhq/device-management-kit';
import { describe, expect, it } from 'vitest';
import { P1_FIRST_CHUNK, P1_LAST_CHUNK } from '../constants';
import {
  type ChunkProgressInfo,
  streamChunkedApdu,
  textPayload,
} from '../utils';

describe('streamChunkedApdu', () => {
  function makeApduResponse(status = 0x9000): ApduResponse {
    return new ApduResponse({
      data: new Uint8Array([1, 2, 3]),
      statusCode: new Uint8Array([(status >> 8) & 0xff, status & 0xff]),
    });
  }

  it('streams empty payload as a single APDU', async (): Promise<void> => {
    const apdus: Uint8Array[] = [];
    const response: ApduResponse = await streamChunkedApdu(
      async (raw: Uint8Array): Promise<ApduResponse> => {
        apdus.push(raw);
        return makeApduResponse();
      },
      {
        ins: 0x03,
        payload: new Uint8Array(0),
      },
    );

    expect(apdus.length).toBe(1);
    expect(apdus[0]?.[2]).toBe(P1_LAST_CHUNK);
    expect(response.data).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('streams multi-chunk payload with P1=0x00 and P1=0x80 and reports progress', async (): Promise<void> => {
    const apdus: Uint8Array[] = [];
    const progressList: number[] = [];
    const payload: Uint8Array = new Uint8Array(500).fill(0xaa);

    const response: ApduResponse = await streamChunkedApdu(
      async (raw: Uint8Array): Promise<ApduResponse> => {
        apdus.push(raw);
        return makeApduResponse();
      },
      {
        ins: 0x03,
        payload,
        chunkSize: 200,
        onProgress: (progressInfo: ChunkProgressInfo): number =>
          progressList.push(progressInfo.progressPercent),
      },
    );

    expect(apdus.length).toBe(3);
    expect(apdus.map((raw: Uint8Array): number => raw[2])).toEqual([
      P1_FIRST_CHUNK,
      P1_FIRST_CHUNK,
      P1_LAST_CHUNK,
    ]);
    expect(progressList.length).toBe(3);
    expect(progressList[0]).toBe(0);
    expect(response).toBeDefined();
  });

  it('stops streaming immediately when an intermediate chunk returns a non-0x9000 status word', async (): Promise<void> => {
    const apdus: Uint8Array[] = [];
    const payload: Uint8Array = new Uint8Array(500).fill(0xcc);

    const response: ApduResponse = await streamChunkedApdu(
      async (raw: Uint8Array): Promise<ApduResponse> => {
        apdus.push(raw);
        if (apdus.length === 2) {
          return makeApduResponse(0x6985);
        }
        return makeApduResponse(0x9000);
      },
      {
        ins: 0x03,
        payload,
        chunkSize: 200,
      },
    );

    expect(apdus.length).toBe(2);
    expect(response.statusCode).toEqual(new Uint8Array([0x69, 0x85]));
  });

  it('throws when cancelled during streaming', async (): Promise<void> => {
    let callCount: number = 0;
    const payload: Uint8Array = new Uint8Array(500).fill(0xbb);

    await expect(
      streamChunkedApdu(
        async (): Promise<ApduResponse> => {
          callCount++;
          return makeApduResponse();
        },
        {
          ins: 0x03,
          payload,
          chunkSize: 100,
          isCancelled: (): boolean => callCount >= 2,
        },
      ),
    ).rejects.toThrow('cancelled');
  });
});

describe('textPayload', (): void => {
  it('encodes strings up to 255 UTF-8 bytes and rejects longer payloads', (): void => {
    const exact255: Uint8Array = textPayload('a'.repeat(255));
    expect(exact255.length).toBe(256);
    expect(exact255[0]).toBe(255);

    expect((): Uint8Array => textPayload('a'.repeat(256))).toThrow(
      'Text payload length (256 bytes) exceeds maximum allowed length of 255 bytes.',
    );

    expect((): Uint8Array => textPayload('🚀'.repeat(64))).toThrow(
      'Text payload length (256 bytes) exceeds maximum allowed length of 255 bytes.',
    );
  });
});
