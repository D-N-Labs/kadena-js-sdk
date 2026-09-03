import {
  ApduResponse,
  type ConnectError,
  type DeviceId,
  DeviceModelId,
  type DisconnectHandler,
  type DmkError,
  type SendApduResult,
  type Transport,
  type TransportArgs,
  TransportConnectedDevice,
  type TransportDiscoveredDevice,
  type TransportIdentifier,
} from '@ledgerhq/device-management-kit';
import { type Either, Right } from 'purify-ts';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { MockKadenaDevice } from './index';

export const mockDmkIdentifier: TransportIdentifier = 'MOCK_DMK_TRANSPORT';

export interface MockDmkTransportOptions {
  readonly deviceModelId?: DeviceModelId;
  readonly deviceName?: string;
  readonly deviceId?: DeviceId;
}

export class MockDmkTransport implements Transport {
  public readonly mockDevice: MockKadenaDevice;
  private readonly _deviceModelId: DeviceModelId;
  private readonly _deviceName: string;
  private readonly _deviceId: DeviceId;
  private readonly _discoveredSubject: Subject<TransportDiscoveredDevice> =
    new Subject<TransportDiscoveredDevice>();
  private readonly _availableDevicesSubject: BehaviorSubject<
    TransportDiscoveredDevice[]
  >;
  private _isDiscovering: boolean = false;
  private _connected: boolean = false;
  private _onDisconnect?: DisconnectHandler;

  constructor(
    mockDevice: MockKadenaDevice = new MockKadenaDevice(),
    options: MockDmkTransportOptions = {},
  ) {
    this.mockDevice = mockDevice;
    this._deviceModelId = options.deviceModelId ?? DeviceModelId.NANO_SP;
    this._deviceName = options.deviceName ?? 'Mock Kadena Ledger Device';
    this._deviceId = options.deviceId ?? 'mock-kadena-device-01';

    const defaultDevice: TransportDiscoveredDevice = {
      id: this._deviceId,
      name: this._deviceName,
      deviceModel: {
        id: this._deviceModelId,
        productName: 'Nano S Plus',
        usbProductId: 0,
        bootloaderUsbProductId: 0,
        usbOnly: false,
        memorySize: 0,
        getBlockSize: function (_p: { firmwareVersion: string }): number {
          throw new Error('Function not implemented.');
        },
        masks: [],
      },
      transport: mockDmkIdentifier,
    };

    this._availableDevicesSubject = new BehaviorSubject<
      TransportDiscoveredDevice[]
    >([defaultDevice]);
  }

  public getIdentifier(): TransportIdentifier {
    return mockDmkIdentifier;
  }

  public isSupported(): boolean {
    return true;
  }

  public startDiscovering(): Observable<TransportDiscoveredDevice> {
    this._isDiscovering = true;
    const discoveredDevice: TransportDiscoveredDevice = {
      id: this._deviceId,
      name: this._deviceName,
      deviceModel: {
        id: this._deviceModelId,
        productName: 'Nano S Plus',
        usbProductId: 0,
        bootloaderUsbProductId: 0,
        usbOnly: false,
        memorySize: 0,
        getBlockSize: function (_p: { firmwareVersion: string }): number {
          throw new Error('Function not implemented.');
        },
        masks: [],
      },
      transport: mockDmkIdentifier,
    };

    setTimeout((): void => {
      if (this._isDiscovering) {
        this._discoveredSubject.next(discoveredDevice);
      }
    }, 0);

    return this._discoveredSubject.asObservable();
  }

  public stopDiscovering(): void {
    this._isDiscovering = false;
  }

  public listenToAvailableDevices(): Observable<TransportDiscoveredDevice[]> {
    return this._availableDevicesSubject.asObservable();
  }

  public async connect({
    deviceId,
    onDisconnect,
  }: {
    deviceId: DeviceId;
    onDisconnect: DisconnectHandler;
  }): Promise<Either<ConnectError, TransportConnectedDevice>> {
    this._connected = true;
    this._onDisconnect = onDisconnect;

    const connectedDevice: TransportConnectedDevice =
      new TransportConnectedDevice({
        id: deviceId,
        deviceModel: {
          id: this._deviceModelId,
          productName: 'Nano S Plus',
          usbProductId: 0,
          bootloaderUsbProductId: 0,
          usbOnly: false,
          memorySize: 0,
          getBlockSize: function (_p: { firmwareVersion: string }): number {
            throw new Error('Function not implemented.');
          },
          masks: [],
        },
        type: 'USB',
        transport: mockDmkIdentifier,
        name: this._deviceName,
        sendApdu: async (apdu: Uint8Array): Promise<SendApduResult> => {
          const rawRes: Uint8Array = this.mockDevice.handleApdu(apdu);
          const data: Uint8Array = rawRes.subarray(0, rawRes.length - 2);
          const statusCode: Uint8Array = rawRes.subarray(rawRes.length - 2);
          return Right(new ApduResponse({ data, statusCode }));
        },
      });

    return Right(connectedDevice);
  }

  public async disconnect({
    connectedDevice,
  }: {
    connectedDevice: TransportConnectedDevice;
  }): Promise<Either<DmkError, void>> {
    this._connected = false;
    if (this._onDisconnect) {
      this._onDisconnect(connectedDevice.id);
    }
    return Right(undefined);
  }

  public get isConnected(): boolean {
    return this._connected;
  }
}

export function mockDmkTransportFactory(
  mockDevice: MockKadenaDevice = new MockKadenaDevice(),
  options?: MockDmkTransportOptions,
): (args?: Partial<TransportArgs>) => MockDmkTransport {
  return (_args?: Partial<TransportArgs>): MockDmkTransport =>
    new MockDmkTransport(mockDevice, options);
}
