import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { startBrowserServer } from '../browser-server.mjs';

test('large JSON preview preserves IDs and updates on the next result', async t => {
  const server = await startBrowserServer();
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  const pane = page.getByRole('region', { name: 'Output content' });
  const result = await pane.evaluate(async el => {
    const { useStore } = await import('/src/store/useStore.ts');
    const frame = () => new Promise(resolve => el.ownerDocument.defaultView.requestAnimationFrame(resolve));
    const steps = [{ uid: 'minify', opId: 'json-minify', args: [], disabled: false }];
    async function preview(output) {
      const start = performance.now();
      useStore.setState({ steps, bakeResult: {
        output, outputType: 'json', byteLength: output.length, durationMs: 0, completedOperations: [],
      } });
      await frame();
      await frame();
      return { ms: Math.round(performance.now() - start), exact: el.querySelector('pre')?.textContent === output };
    }
    const large = await preview('[' + Array(300_000).fill('9007199254740993').join(',') + ']');
    const next = await preview('[]');
    return { large, next };
  });
  t.diagnostic(`300k ID preview: ${result.large.ms} ms, next update: ${result.next.ms} ms`);
  assert.ok(result.large.exact && result.next.exact);
});
