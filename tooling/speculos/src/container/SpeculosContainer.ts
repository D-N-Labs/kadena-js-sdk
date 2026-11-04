import {
  DeviceModelId,
  type TransportFactory,
} from '@ledgerhq/device-management-kit';
import { speculosTransportFactory } from '@ledgerhq/device-transport-kit-speculos';
import process from 'node:process';
import {
  GenericContainer,
  type StartedTestContainer,
  Wait,
} from 'testcontainers';
import {
  isTouchDeviceModel,
  parseSpeculosDeviceModel,
  resolveSpeculosImage,
  toSpeculosCliModel,
} from './speculos.utils';
import {
  enableSpeculosBlindSigning,
  enableSpeculosExpertMode,
} from './speculosSettings.utils';

/**
 * ELF location in the d-n-labs images (their CMD ends with it). `withCommand` replaces the image
 * CMD as a whole, so the path has to be passed again; `appElfHostPath` is mounted here too.
 */
const APP_ELF_PATH: string = '/speculos/apps/app.elf';

export type DisplayMode = 'headless' | 'qt' | 'text';

export interface SpeculosContainerOptions {
  readonly image?: string;
  readonly imageRepo?: string;
  readonly version?: string;
  readonly modelId?: DeviceModelId;
  /** Host ELF to bind-mount over the image's app, e.g. a locally built app on the upstream image. */
  readonly appElfHostPath?: string;
  readonly apiPort?: number;
  readonly apduPort?: number;
  readonly hostPort?: number;
  readonly display?: DisplayMode;
  readonly seed?: string;
  readonly extraArgs?: readonly string[];
  readonly startupTimeoutMs?: number;
  readonly enableExpertMode?: boolean;
  readonly enableBlindSigning?: boolean;
  readonly platform?: string;
}

export class StartedSpeculosContainer {
  private readonly runningContainer: StartedTestContainer;
  private readonly targetApiPort: number;
  private readonly deviceModel: DeviceModelId;
  private expertModeEnabled: boolean = false;

  constructor(
    container: StartedTestContainer,
    apiPort: number,
    model: DeviceModelId,
  ) {
    this.runningContainer = container;
    this.targetApiPort = apiPort;
    this.deviceModel = model;
  }

  public get id(): string {
    return this.runningContainer.getId();
  }

  public get host(): string {
    return this.runningContainer.getHost();
  }

  public get port(): number {
    return this.runningContainer.getMappedPort(this.targetApiPort);
  }

  public get url(): string {
    return `http://${this.host}:${this.port}`;
  }

  public get model(): DeviceModelId {
    return this.deviceModel;
  }

  public async enableExpertMode(): Promise<void> {
    await enableSpeculosExpertMode(this.url, this.deviceModel, 30_000);
    this.expertModeEnabled = true;
  }

  public async enableBlindSigning(): Promise<void> {
    await enableSpeculosBlindSigning(this.url, this.deviceModel, 30_000, {
      fallbackToExpertMode: !this.expertModeEnabled,
    });
    this.expertModeEnabled = true;
  }

  public async stop(): Promise<void> {
    await this.runningContainer.stop();
  }
}

export class SpeculosContainer {
  private readonly options: SpeculosContainerOptions;

  constructor(options: SpeculosContainerOptions = {}) {
    this.options = options;
  }

  public getModel(): DeviceModelId {
    if (this.options.modelId) {
      return this.options.modelId;
    }
    const envDevice: string | undefined = process.env.SPECULOS_DEVICE?.trim();
    if (envDevice) {
      const parsed: DeviceModelId | undefined =
        parseSpeculosDeviceModel(envDevice);
      if (parsed) {
        return parsed;
      }
    }
    return DeviceModelId.NANO_SP;
  }

  public getImage(): string {
    return resolveSpeculosImage({
      image: this.options.image,
      imageRepo: this.options.imageRepo,
      version: this.options.version,
      model: this.getModel(),
    });
  }

  public getTransportFactory(
    baseUrl: string = `http://127.0.0.1:${this.options.hostPort ?? this.options.apiPort ?? 5000}`,
  ): TransportFactory {
    return speculosTransportFactory(baseUrl, true, this.getModel());
  }

  public async start(): Promise<StartedSpeculosContainer> {
    const model: DeviceModelId = this.getModel();
    const image: string = this.getImage();
    const apiPort: number = this.options.apiPort ?? 5000;
    const apduPort: number = this.options.apduPort ?? 9999;
    const display: DisplayMode = this.options.display ?? 'headless';
    const timeoutMs: number = this.options.startupTimeoutMs ?? 60_000;

    const platform: string =
      this.options.platform ??
      process.env.DOCKER_DEFAULT_PLATFORM ??
      'linux/amd64';

    let container: GenericContainer = new GenericContainer(image)
      .withPlatform(platform)
      .withWaitStrategy(
        Wait.forHttp('/events?currentscreenonly=true', apiPort)
          .forStatusCode(200)
          .forResponsePredicate((body: string): boolean =>
            body.toLowerCase().includes('kadena'),
          )
          .withStartupTimeout(timeoutMs),
      );

    container = this.options.hostPort
      ? container.withExposedPorts({
          container: apiPort,
          host: this.options.hostPort,
        })
      : container.withExposedPorts(apiPort);

    if (this.options.appElfHostPath) {
      container = container.withBindMounts([
        {
          source: this.options.appElfHostPath,
          target: APP_ELF_PATH,
          mode: 'ro',
        },
      ]);
    }

    const commandArgs: string[] = [
      '--model',
      toSpeculosCliModel(model),
      '--display',
      display,
      '--api-port',
      apiPort.toString(),
      '--apdu-port',
      apduPort.toString(),
      ...(this.options.seed ? ['--seed', this.options.seed] : []),
      ...(this.options.extraArgs ?? []),
      APP_ELF_PATH,
    ];

    const started: StartedTestContainer = await container
      .withCommand(commandArgs)
      .start();
    const instance: StartedSpeculosContainer = new StartedSpeculosContainer(
      started,
      apiPort,
      model,
    );

    if (this.options.enableBlindSigning === true) {
      await instance.enableBlindSigning();
      if (
        this.options.enableExpertMode !== false &&
        !isTouchDeviceModel(model)
      ) {
        await instance.enableExpertMode();
      }
    } else if (this.options.enableExpertMode !== false) {
      await instance.enableExpertMode();
    }

    return instance;
  }
}
