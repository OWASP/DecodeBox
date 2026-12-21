import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('status details fit narrow screens and stay on one row on desktop', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(server.resolvedUrls.local[0]);

  const status = page.getByRole('contentinfo', { name: 'Status' });
  const autoRun = status.getByRole('button');
  const fits = () => status.evaluate(el => el.scrollWidth <= el.clientWidth);
  await status.getByText('UTF-8').waitFor({ state: 'attached' });
  await status.evaluate(async el => { await el.ownerDocument.fonts.ready; });
  assert.equal(await fits(), true);
  await autoRun.click();
  assert.equal(await autoRun.textContent(), 'Auto-run: OFF');
  await autoRun.click();
  assert.equal(await autoRun.textContent(), 'Auto-run: ON');

  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('SGVsbG8=');
  await page.getByRole('button', { name: 'Output', exact: true }).click();
  await page.getByRole('button', { name: 'Use as recipe' }).click();
  await status.getByText('out: 5 bytes').waitFor({ timeout: 5000 });
  for (const width of [320, 360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await fits(), true, `status overflows at ${width}px`);
  }
  const first = await autoRun.boundingBox();
  const last = await status.getByText('UTF-8').boundingBox();
  assert.equal(first.y, last.y);
});
