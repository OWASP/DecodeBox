import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';

test('a working SDK with an uncaught script error fails the Chromium check', async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/javascript' });
    response.end("globalThis.DecodeBox = { executeOperation: () => 'Hello' }; throw Error('SDK initialization error');");
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/`;
    await assert.rejects(promisify(execFile)(process.execPath, ['scripts/check-sdk-browser.mjs', base]),
      error => error.code === 1 && /Uncaught JavaScript error loading .*SDK initialization error/.test(error.stderr));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('mobile menu keyboard focus order', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  await page.goto(new URL('../../dist/decodebox.html', import.meta.url).href);

  const trigger = page.getByRole('button', { name: 'Main menu', exact: true });
  const menu = page.getByRole('menu');
  const documentation = menu.getByRole('menuitem', { name: 'Documentation' });
  const loadFile = page.getByRole('button', { name: 'Load a file' });
  const skipLink = page.getByRole('link', { name: 'Skip to input' });
  const hasFocus = locator => locator.evaluate(el => el === el.ownerDocument.activeElement);

  for (const [key, destination, preceding] of [
    ['Tab', loadFile, trigger],
    ['Shift+Tab', trigger, skipLink],
  ]) {
    await t.test(key, async () => {
      await trigger.press('Enter');
      await page.keyboard.press('ArrowDown');
      assert(await hasFocus(documentation));

      await page.keyboard.press(key);
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      assert.equal(await menu.count(), 0);
      assert(await hasFocus(destination), key + ' should focus ' + await destination.getAttribute('aria-label'));

      await page.keyboard.press('Shift+Tab');
      assert(await hasFocus(preceding), 'Backward navigation should resume from the destination');
    });
  }
});
