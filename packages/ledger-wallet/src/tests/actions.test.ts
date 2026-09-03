import {
  DeviceActionStatus,
  DeviceManagementKit,
  DeviceManagementKitBuilder,
} from '@ledgerhq/device-management-kit';
import { firstValueFrom, toArray } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  GetAppAndVersionAction,
  GetPublicKeyAction,
  OpenKadenaAppAction,
  SignHashAction,
  SignTransactionAction,
} from '../actions';
import { mockDmkTransportFactory, MockKadenaDevice } from './mock';

describe('Kadena DMK DeviceActions', () => {
  let mockDevice: MockKadenaDevice;
  let dmk: DeviceManagementKit;
  let sessionId: string;

  beforeEach(async () => {
    mockDevice = new MockKadenaDevice();
    dmk = new DeviceManagementKitBuilder()
      .addTransport(mockDmkTransportFactory(mockDevice))
      .build();

    const discovered = await firstValueFrom(dmk.startDiscovering({}));
    sessionId = await dmk.connect({ device: discovered });
  });

  describe('GetPublicKeyAction', () => {
    it('executes public key derivation flow and emits states', async () => {
      const action: GetPublicKeyAction = new GetPublicKeyAction({
        path: "m/44'/626'/0'",
        prompt: false,
      });

      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      expect(states.length).toBeGreaterThanOrEqual(2);

      const pendingState = states.find(
        (s) => s.status === DeviceActionStatus.Pending,
      );
      expect(pendingState).toBeDefined();

      const completedState = states.find(
        (s) => s.status === DeviceActionStatus.Completed,
      );
      expect(completedState).toBeDefined();
      if (
        completedState &&
        completedState.status === DeviceActionStatus.Completed
      ) {
        expect(completedState.output.publicKey.length).toBe(64);
        expect(completedState.output.address).toBe(
          `k:${completedState.output.publicKey}`,
        );
      }
    });

    it('emits error state on device error', async () => {
      mockDevice.simulateDeviceLocked = true;
      const action: GetPublicKeyAction = new GetPublicKeyAction({
        path: "m/44'/626'/0'",
        prompt: true,
      });

      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      const errorState = states.find(
        (s) => s.status === DeviceActionStatus.Error,
      );
      expect(errorState).toBeDefined();
    });

    it('supports cancellation before execution', () => {
      const action: GetPublicKeyAction = new GetPublicKeyAction({
        path: "m/44'/626'/0'",
      });

      const { cancel } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      expect(typeof cancel).toBe('function');
      cancel();
    });
  });

  describe('SignHashAction', () => {
    it('executes hash signing workflow and returns signature', async () => {
      const hash: Uint8Array = new Uint8Array(32).fill(0x33);
      const action: SignHashAction = new SignHashAction({
        path: "m/44'/626'/0'",
        hash,
      });

      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      const completed = states.find(
        (s) => s.status === DeviceActionStatus.Completed,
      );
      expect(completed).toBeDefined();
      if (completed && completed.status === DeviceActionStatus.Completed) {
        expect(completed.output.length).toBe(64);
      }
    });

    it('emits error state on user rejection', async () => {
      mockDevice.simulateUserRejection = true;
      const hash: Uint8Array = new Uint8Array(32).fill(0x33);
      const action: SignHashAction = new SignHashAction({
        path: "m/44'/626'/0'",
        hash,
      });

      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      expect(states.some((s) => s.status === DeviceActionStatus.Error)).toBe(
        true,
      );
    });

    it('supports cancellation in SignHashAction', () => {
      const hash: Uint8Array = new Uint8Array(32).fill(0x33);
      const action: SignHashAction = new SignHashAction({
        path: "m/44'/626'/0'",
        hash,
      });

      const { cancel } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });
      expect(typeof cancel).toBe('function');
      cancel();
    });
  });

  describe('SignTransactionAction', () => {
    it('executes single-chunk transaction signing flow', async () => {
      const action: SignTransactionAction = new SignTransactionAction({
        path: "m/44'/626'/0'",
        tx: '(coin.transfer "k:a" "k:b" 1.0)',
      });

      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      const completed = states.find(
        (s) => s.status === DeviceActionStatus.Completed,
      );
      expect(completed).toBeDefined();
      if (completed && completed.status === DeviceActionStatus.Completed) {
        expect(completed.output.length).toBe(64);
      }
    });

    it('executes multi-chunk transaction signing flow with progress updates', async () => {
      const longTx: string = `(defun test-long-tx () "${'X'.repeat(500)}")`;
      const action: SignTransactionAction = new SignTransactionAction({
        path: "m/44'/626'/0'",
        tx: longTx,
      });

      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      const pendingStates = states.filter(
        (s) => s.status === DeviceActionStatus.Pending,
      );
      expect(pendingStates.length).toBeGreaterThanOrEqual(2);

      const completed = states.find(
        (s) => s.status === DeviceActionStatus.Completed,
      );
      expect(completed).toBeDefined();
    });

    it('emits error state on device rejection during chunked signing', async () => {
      mockDevice.simulateUserRejection = true;
      const action: SignTransactionAction = new SignTransactionAction({
        path: "m/44'/626'/0'",
        tx: '(coin.transfer "k:a" "k:b" 1.0)',
      });

      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });
      const states = await firstValueFrom(observable.pipe(toArray()));
      expect(states.some((s) => s.status === DeviceActionStatus.Error)).toBe(
        true,
      );
    });

    it('supports cancellation in SignTransactionAction', () => {
      const action: SignTransactionAction = new SignTransactionAction({
        path: "m/44'/626'/0'",
        tx: 'test',
      });
      const { cancel } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });
      expect(typeof cancel).toBe('function');
      cancel();
    });
  });

  describe('OpenKadenaAppAction', () => {
    it('completes when app is already open and responsive', async () => {
      const action: OpenKadenaAppAction = new OpenKadenaAppAction();
      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      const completed = states.find(
        (s) => s.status === DeviceActionStatus.Completed,
      );
      expect(completed).toBeDefined();
    });

    it('attempts to open app when not open initially', async () => {
      mockDevice.simulateAppNotOpen = true;
      const action: OpenKadenaAppAction = new OpenKadenaAppAction();
      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      expect(states.length).toBeGreaterThanOrEqual(2);
    });

    it('supports cancellation in OpenKadenaAppAction', () => {
      const action: OpenKadenaAppAction = new OpenKadenaAppAction();
      const { cancel } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });
      expect(typeof cancel).toBe('function');
      cancel();
    });
  });

  describe('GetAppAndVersionAction', () => {
    it('executes version inquiry flow and emits pending and completed states', async () => {
      const action: GetAppAndVersionAction = new GetAppAndVersionAction();

      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      expect(states.length).toBeGreaterThanOrEqual(2);

      const pendingState = states.find(
        (s) => s.status === DeviceActionStatus.Pending,
      );
      expect(pendingState).toBeDefined();
      expect(
        pendingState?.intermediateValue?.requiredUserInteraction,
      ).toContain('Querying app and version');

      const completedState = states.find(
        (s) => s.status === DeviceActionStatus.Completed,
      );
      expect(completedState).toBeDefined();
      if (
        completedState &&
        completedState.status === DeviceActionStatus.Completed
      ) {
        expect(completedState.output.name).toBe('Kadena');
        expect(completedState.output.version).toBe('1.2.0');
      }
    });

    it('emits error state on device error', async () => {
      mockDevice.simulateDeviceLocked = true;
      const action: GetAppAndVersionAction = new GetAppAndVersionAction();

      const { observable } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      const states = await firstValueFrom(observable.pipe(toArray()));
      const errorState = states.find(
        (s) => s.status === DeviceActionStatus.Error,
      );
      expect(errorState).toBeDefined();
      expect(errorState?.error).toBeDefined();
    });

    it('supports cancellation before execution', () => {
      const action: GetAppAndVersionAction = new GetAppAndVersionAction();

      const { cancel } = dmk.executeDeviceAction({
        sessionId,
        deviceAction: action,
      });

      expect(typeof cancel).toBe('function');
      cancel();
    });

    it('catches unexpected exceptions during execution across all device actions', async () => {
      const failingApi: any = {
        sendCommand: () => Promise.reject(new Error('Network failure')),
        sendApdu: () => Promise.reject(new Error('Network failure')),
      };

      const a1: GetPublicKeyAction = new GetPublicKeyAction({
        path: "m/44'/626'/0'",
      });
      const r1 = a1._execute(failingApi);
      const s1 = await firstValueFrom(r1.observable.pipe(toArray()));
      expect(s1.some((s: any) => s.status === DeviceActionStatus.Error)).toBe(
        true,
      );

      const a2: SignHashAction = new SignHashAction({
        path: "m/44'/626'/0'",
        hash: new Uint8Array(32),
      });
      const r2 = a2._execute(failingApi);
      const s2 = await firstValueFrom(r2.observable.pipe(toArray()));
      expect(s2.some((s: any) => s.status === DeviceActionStatus.Error)).toBe(
        true,
      );

      const a3: SignTransactionAction = new SignTransactionAction({
        path: "m/44'/626'/0'",
        tx: 'test',
      });
      const r3 = a3._execute(failingApi);
      const s3 = await firstValueFrom(r3.observable.pipe(toArray()));
      expect(s3.some((s: any) => s.status === DeviceActionStatus.Error)).toBe(
        true,
      );

      const a4: OpenKadenaAppAction = new OpenKadenaAppAction();
      const r4 = a4._execute(failingApi);
      const s4 = await firstValueFrom(r4.observable.pipe(toArray()));
      expect(s4.some((s: any) => s.status === DeviceActionStatus.Error)).toBe(
        true,
      );

      const a5: GetAppAndVersionAction = new GetAppAndVersionAction();
      const r5 = a5._execute(failingApi);
      const s5 = await firstValueFrom(r5.observable.pipe(toArray()));
      expect(s5.some((s: any) => s.status === DeviceActionStatus.Error)).toBe(
        true,
      );
    });
  });
});
