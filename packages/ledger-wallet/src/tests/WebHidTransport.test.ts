import { describe, expect, it } from 'vitest';
import {
  webHidIdentifier,
  WebHidTransport,
  webHidTransportFactory,
} from '../transports/WebHidTransport';

describe('WebHidTransport Module', (): void => {
  it('exports WebHidTransport class, factory, and identifier', (): void => {
    expect(WebHidTransport).toBeDefined();
    expect(typeof webHidTransportFactory).toBe('function');
    expect(webHidIdentifier).toBeDefined();
  });
});
