import { ApduResponse } from '@ledgerhq/device-management-kit';
import { describe, expect, it } from 'vitest';
import { streamChunkedApdu } from '../utils/apduStreamer';

describe('streamChunkedApdu', () => {
  function makeApduResponse(status = 0x9000): ApduResponse {
    return new ApduResponse({
      data: new Uint8Array([1, 2, 3]),
      statusCode: new Uint8Array([(status >> 8) & 0xff, status & 0xff]),
    });
  }

  it('streams empty payload as a single APDU', async () => {
    const apdus: Uint8Array[] = [];
    const response = await streamChunkedApdu(
      async (raw) => {
        apdus.push(raw);
        return makeApduResponse();
      },
      {
        ins: 0x03,
        payload: new Uint8Array(0),
      },
    );

    expect(apdus.length).toBe(1);
    expect(response.data).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('streams multi-chunk payload and reports progress', async () => {
    const apdus: Uint8Array[] = [];
    const progressList: number[] = [];
    const payload = new Uint8Array(500).fill(0xaa);

    const response = await streamChunkedApdu(
      async (raw) => {
        apdus.push(raw);
        return makeApduResponse();
      },
      {
        ins: 0x03,
        payload,
        chunkSize: 200,
        onProgress: (p) => progressList.push(p.progressPercent),
      },
    );

    expect(apdus.length).toBe(3); // 200 + 200 + 100
    expect(progressList.length).toBe(3);
    expect(progressList[0]).toBe(0);
    expect(response).toBeDefined();
  });

  it('throws when cancelled during streaming', async () => {
    let callCount = 0;
    const payload = new Uint8Array(500).fill(0xbb);

    await expect(
      streamChunkedApdu(
        async () => {
          callCount++;
          return makeApduResponse();
        },
        {
          ins: 0x03,
          payload,
          chunkSize: 100,
          isCancelled: () => callCount >= 2,
        },
      ),
    ).rejects.toThrow('cancelled');
  });
});
