import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, devices, firefox, webkit } from 'playwright-core';
import { createServer } from 'vite';

let server;
let cacheDir;
let url;
before(async () => {
  cacheDir = mkdtempSync(join(tmpdir(), 'decodebox-vite-'));
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  url = server.resolvedUrls.local[0];
});
after(async () => {
  await server?.close();
  if (cacheDir) rmSync(cacheDir, { recursive: true, force: true, maxRetries: 3 });
});

const profiles = [
  [webkit, devices['iPhone 16 Pro Max']],
  [chromium, devices['Galaxy A55']],
  [firefox, { viewport: { width: 390, height: 844 }, hasTouch: true }],
];

for (const [engine, profile] of profiles) {
  test(`${engine.name()} mobile header`, async t => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage(profile);
    await page.goto(url);
    const trigger = page.getByRole('button', { name: 'Main menu' });
    const menu = page.getByRole('menu');

    await t.test('a second tap closes the focused menu on every cycle', async () => {
      for (let i = 0; i < 3; i++) {
        await trigger.tap();
        await menu.waitFor();
        assert.equal(await menu.getByRole('menuitem').first().evaluate(
          el => el === el.ownerDocument.activeElement,
        ), true);
        await trigger.tap();
        await menu.waitFor({ state: 'detached', timeout: 3000 });
        assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      }
    });

    await t.test('tapping another menu button activates it before dismissal', async () => {
      await page.reload();
      await trigger.tap();
      await menu.getByRole('menuitem', { name: 'Keyboard shortcuts' }).tap();
      const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
      await dialog.waitFor({ timeout: 3000 });
      assert.equal(await menu.count(), 0);
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      assert.equal(await trigger.evaluate(el => el === el.ownerDocument.activeElement), true);
    });
  });
}
