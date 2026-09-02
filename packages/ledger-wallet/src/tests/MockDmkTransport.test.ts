import type {
  ConnectError,
  DmkError,
  SendApduResult,
  Transport,
  TransportConnectedDevice,
  TransportDiscoveredDevice,
} from '@ledgerhq/device-management-kit';
import type { Either } from 'purify-ts';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import {
  MockDmkTransport,
  MockKadenaDevice,
  mockDmkIdentifier,
  mockDmkTransportFactory,
} from '../mock';

describe('MockDmkTransport', () => {
  it('implements Transport interface properly', async (): Promise<void> => {
    const mockDevice: MockKadenaDevice = new MockKadenaDevice();
    const transport: MockDmkTransport = new MockDmkTransport(mockDevice, {
      deviceName: 'Custom Nano',
      deviceId: 'custom-id-1',
    });

    expect(transport.getIdentifier()).toBe(mockDmkIdentifier);
    expect(transport.isSupported()).toBe(true);
    expect(transport.isConnected).toBe(false);

    const available: TransportDiscoveredDevice[] = await firstValueFrom(
      transport.listenToAvailableDevices(),
    );
    expect(available.length).toBe(1);
    expect(available[0]?.id).toBe('custom-id-1');

    const discovered: TransportDiscoveredDevice = await firstValueFrom(
      transport.startDiscovering(),
    );
    expect(discovered.id).toBe('custom-id-1');
    transport.stopDiscovering();

    const onDisconnect = vi.fn();
    const connectEither: Either<ConnectError, TransportConnectedDevice> =
      await transport.connect({
        deviceId: 'custom-id-1',
        onDisconnect,
      });
    expect(connectEither.isRight()).toBe(true);
    expect(transport.isConnected).toBe(true);

    const connectedDevice: TransportConnectedDevice =
      connectEither.unsafeCoerce();
    expect(connectedDevice.name).toBe('Custom Nano');

    const apduRes: SendApduResult = await connectedDevice.sendApdu(
      new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x00]),
    );
    expect(apduRes.isRight()).toBe(true);

    const disconnectRes: Either<DmkError, void> = await transport.disconnect({
      connectedDevice,
    });
    expect(disconnectRes.isRight()).toBe(true);
    expect(transport.isConnected).toBe(false);
    expect(onDisconnect).toHaveBeenCalledWith('custom-id-1');
  });

  it('creates transport via factory', (): void => {
    const factory = mockDmkTransportFactory();
    expect(typeof factory).toBe('function');
    const instance: Transport = factory();
    expect(instance).toBeInstanceOf(MockDmkTransport);
  });
});
