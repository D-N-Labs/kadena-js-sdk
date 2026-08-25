import { describe, expect, test } from 'vitest';
import { unique } from './utils';

describe('unique', (): void => {
  test('should return unique values from an array with duplicates', (): void => {
    const cmdHashes: string[] = [
      'NjduEShgzrjEmAVhprS85hst7mvCqOo6qjGH5j5WHro',
      'pMohh9G2NT1jQn4byK1iwvoLopbnU86NeNPSUq8I0ik',
      'pMohh9G2NT1jQn4byK1iwvoLopbnU86NeNPSUq8I0ik',
    ];

    const result: string[] = unique(cmdHashes);

    expect(result).toEqual([
      'NjduEShgzrjEmAVhprS85hst7mvCqOo6qjGH5j5WHro',
      'pMohh9G2NT1jQn4byK1iwvoLopbnU86NeNPSUq8I0ik',
    ]);
  });

  test('should return same array if all values are unique', (): void => {
    const input: string[] = ['a', 'b', 'c'];
    expect(unique(input)).toEqual(['a', 'b', 'c']);
  });

  test('should return empty array for empty input', (): void => {
    expect(unique([])).toEqual([]);
  });
});
