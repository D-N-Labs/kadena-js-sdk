import {
  type Apdu,
  ApduBuilder,
  type ApduResponse,
  CommandUtils,
} from '@ledgerhq/device-management-kit';
import {
  CLA_KADENA,
  MAX_APDU_PAYLOAD_SIZE,
  P1_FIRST_CHUNK,
  P1_LAST_CHUNK,
} from '../constants';

export interface ChunkProgressInfo {
  readonly chunkIndex: number;
  readonly totalChunks: number;
  readonly offset: number;
  readonly totalBytes: number;
  readonly progressPercent: number;
  readonly isLastChunk: boolean;
}

export interface StreamChunkedApduOptions {
  readonly ins: number;
  readonly payload: Uint8Array;
  readonly cla?: number;
  readonly p2?: number;
  readonly chunkSize?: number;
  readonly getP1?: (isLastChunk: boolean, chunkIndex: number) => number;
  readonly onProgress?: (info: ChunkProgressInfo) => void;
  readonly isCancelled?: () => boolean;
}

export async function streamChunkedApdu(
  sendRawApdu: (apdu: Uint8Array) => Promise<ApduResponse>,
  options: StreamChunkedApduOptions,
): Promise<ApduResponse> {
  const {
    ins,
    payload,
    cla = CLA_KADENA,
    p2 = 0x00,
    chunkSize = MAX_APDU_PAYLOAD_SIZE,
    getP1 = (isLast: boolean): number =>
      isLast ? P1_LAST_CHUNK : P1_FIRST_CHUNK,
    onProgress,
    isCancelled,
  } = options;

  if (payload.length === 0) {
    const apdu: Apdu = new ApduBuilder({
      cla,
      ins,
      p1: getP1(true, 0),
      p2,
    }).build();
    return sendRawApdu(apdu.getRawApdu());
  }

  const totalChunks: number = Math.ceil(payload.length / chunkSize);
  let offset: number = 0;
  let chunkIndex: number = 0;
  let finalResponse: ApduResponse | undefined;

  while (offset < payload.length) {
    if (isCancelled?.()) {
      throw new Error('APDU streaming cancelled.');
    }

    const currentChunkSize: number = Math.min(
      chunkSize,
      payload.length - offset,
    );
    const isLastChunk: boolean = offset + currentChunkSize >= payload.length;
    const p1: number = getP1(isLastChunk, chunkIndex);
    const chunkData: Uint8Array = payload.subarray(
      offset,
      offset + currentChunkSize,
    );

    const progressPercent: number = Math.round((offset / payload.length) * 100);
    onProgress?.({
      chunkIndex,
      totalChunks,
      offset,
      totalBytes: payload.length,
      progressPercent,
      isLastChunk,
    });

    const apdu: Apdu = new ApduBuilder({
      cla,
      ins,
      p1,
      p2,
    })
      .addBufferToData(chunkData)
      .build();

    finalResponse = await sendRawApdu(apdu.getRawApdu());

    if (!CommandUtils.isSuccessResponse(finalResponse)) {
      return finalResponse;
    }

    offset += currentChunkSize;
    chunkIndex++;
  }

  if (!finalResponse) {
    throw new Error('No response received from APDU streaming.');
  }

  return finalResponse;
}
