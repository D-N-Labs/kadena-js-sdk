import { expect } from '@playwright/test';
import { test } from './fixtures';

test.describe('device screens', () => {
  test('home screen shows the Kadena app with its hitboxes', async ({
    device,
  }) => {
    await device.getByText(/kadena/i).waitFor();
    const home = await device.capture('home');

    expect(home.events.length).toBeGreaterThan(0);
    expect(device.availableActions(home).length).toBeGreaterThan(0);
  });

  test('opens app settings and returns home', async ({
    device,
    speculosApp,
  }) => {
    const home = await device.capture('settings/01-home');

    if (device.isTouch) {
      await device.tapZone('settings');
      await device.getByText(/expert mode/i).waitFor();
      await device.capture('settings/02-settings');

      await device.tapZone('back');
    } else if (speculosApp.legacy) {
      await device.navigateUntilText(/expert mode/i);
      await device.capture('settings/02-expert-mode');
      await device.navigateUntilText(/blind sign/i);
      await device.capture('settings/03-blind-sign');
      await device.navigateUntilText(/ready/i, { button: 'left' });
    } else {
      const settings = await device.navigateUntilText(/settings/i);
      await device.capture('settings/02-settings-entry');
      await device.press('both');
      await device.waitForChange(settings);
      await device.capture('settings/03-settings');
      await device.navigateUntilText(/^back$/i);
      await device.press('both');
      await device.navigateUntilText(/ready|kadena/i, { button: 'left' });
    }

    await device.waitForScreen((s) => s.text === home.text);
    await device.capture('settings/99-home');
  });
});
