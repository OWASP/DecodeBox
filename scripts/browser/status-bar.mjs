import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('status scrolls both ways on narrow screens and fits on desktop', async t => {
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
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(server.resolvedUrls.local[0]);

  const status = page.getByRole('contentinfo', { name: 'Status' });
  const autoRun = status.getByRole('button');
  const encoding = status.getByText('UTF-8');
  await encoding.waitFor({ state: 'attached' });
  await status.evaluate(async el => { await el.ownerDocument.fonts.ready; });

  async function checkLayout(width) {
    const bar = await status.boundingBox();
    assert.equal(bar.height, 22);
    assert.ok(bar.x >= 0 && bar.x + bar.width <= width, `footer exceeds ${width}px`);
    const overflow = await status.evaluate(el => el.scrollWidth - el.clientWidth);
    if (width === 1280) assert.equal(overflow, 0);
    if (width === 320) assert.ok(overflow > 0);
    if (overflow > 0) {
      const footer = await status.elementHandle();
      await status.hover();
      await page.mouse.wheel(overflow + 2, 0);
      await page.waitForFunction(el => el.scrollLeft + el.clientWidth >= el.scrollWidth - 1, footer, { timeout: 5000 });
      const last = await encoding.boundingBox();
      assert.ok(last.x >= bar.x && last.x + last.width <= bar.x + bar.width + 1);
      assert.equal(await status.evaluate(el => el.ownerDocument.documentElement.scrollLeft), 0);
      await page.mouse.wheel(-overflow - 2, 0);
      await page.waitForFunction(el => el.scrollLeft === 0, footer, { timeout: 5000 });
    }
    assert.equal((await autoRun.boundingBox()).y, (await encoding.boundingBox()).y);
  }

  await checkLayout(390);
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
    await checkLayout(width);
  }
});
