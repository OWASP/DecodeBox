/* global window */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

// Exceeds WORKER_THRESHOLD (64 KiB) so inspect() offloads to the Web Worker.
const oldPayload = btoa(`OLD_WORKER_RESULT:${'a'.repeat(50_000)}`);
const newPayload = btoa(`NEW_WORKER_RESULT:${'b'.repeat(50_000)}`);

test('ignores a stale worker response after the input changes and finishes loading', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  t.after(() => server.close());
  await server.listen();

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.addInitScript(() => {
    const RealWorker = window.Worker;
    let heldId = null;
    let heldEvent = null;
    const listeners = new Set();

    window.__workerInspectCount = 0;
    window.__heldWorkerResolved = false;
    window.__releaseHeldWorkerResponse = () => {
      if (!heldEvent) return false;
      const event = heldEvent;
      heldEvent = null;
      for (const listener of listeners) listener(event);
      return true;
    };

    window.Worker = class MockWorker {
      constructor(url, options) {
        this._real = new RealWorker(url, options);
        this._real.addEventListener('message', (event) => {
          if (event.data && event.data.id === heldId) {
            heldEvent = new MessageEvent('message', { data: event.data });
            window.__heldWorkerResolved = true;
            return;
          }
          for (const listener of listeners) listener(event);
        });
      }

      postMessage(message, transfer) {
        if (message && message.kind === 'inspect') {
          window.__workerInspectCount += 1;
          if (window.__workerInspectCount === 1) heldId = message.id;
        }
        this._real.postMessage(message, transfer);
      }

      addEventListener(type, listener) {
        if (type === 'message') {
          listeners.add(listener);
          return;
        }
        this._real.addEventListener(type, listener);
      }

      removeEventListener(type, listener) {
        if (type === 'message') {
          listeners.delete(listener);
          return;
        }
        this._real.removeEventListener(type, listener);
      }

      terminate() {
        this._real.terminate();
      }
    };
  });

  await page.goto(server.resolvedUrls.local[0]);

  const input = page.getByRole('textbox', { name: 'Input', exact: true });
  const output = page.getByRole('region', { name: 'Output content' });
  const status = page.getByRole('contentinfo', { name: 'Status' });

  await input.fill(oldPayload);
  await page.waitForFunction(() => window.__workerInspectCount === 1 && window.__heldWorkerResolved);
  await status.getByText('Working', { exact: true }).waitFor();

  await input.fill(newPayload);
  await page.waitForFunction(() => window.__workerInspectCount === 2);
  await output.getByText(/NEW_WORKER_RESULT:/).waitFor({ timeout: 10_000 });
  await status.getByText('Ready', { exact: true }).waitFor({ timeout: 10_000 });

  const released = await page.evaluate(() => window.__releaseHeldWorkerResponse());
  assert.equal(released, true);

  await status.getByText('Ready', { exact: true }).waitFor();
  assert.doesNotMatch(await output.innerText(), /OLD_WORKER_RESULT:/);
  assert.match(await output.innerText(), /NEW_WORKER_RESULT:/);
  assert.deepEqual(await page.pageErrors(), []);
});
