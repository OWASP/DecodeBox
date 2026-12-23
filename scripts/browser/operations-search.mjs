import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('clearing searches by keyboard restores focus in Operations and layer search', async t => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'decodebox-vite-'));
  let server;
  t.after(async () => {
    await server?.close();
    rmSync(cacheDir, { recursive: true, force: true, maxRetries: 3 });
  });
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);

  const search = page.getByRole('searchbox', { name: 'Search operations' });
  const clear = page.getByRole('button', { name: 'Clear the search' });
  const category = page.getByText('Data format', { exact: true });
  const focused = el => el === el.ownerDocument.activeElement;
  await category.waitFor();

  for (const key of ['Enter', 'Space']) {
    await search.fill('no-such-operation-xyz');
    await page.getByText('No operations found.').waitFor();
    assert.equal(await category.isVisible(), false);
    await page.keyboard.press('Tab');
    assert.equal(await clear.evaluate(focused), true);
    await page.keyboard.press(key);
    await category.waitFor({ timeout: 3000 });
    assert.equal(await search.inputValue(), '');
    assert.equal(await search.evaluate(focused), true);
  }

  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('SGVsbG8=');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const layers = page.getByRole('searchbox', { name: /Search every layer/ });
  await layers.fill('Hello');
  await page.keyboard.press('Tab');
  assert.equal(await clear.evaluate(focused), true);
  await page.keyboard.press('Enter');
  await clear.waitFor({ state: 'detached', timeout: 3000 });
  assert.equal(await layers.inputValue(), '');
  assert.equal(await layers.evaluate(focused), true);
});
