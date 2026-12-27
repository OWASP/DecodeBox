import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startBrowserServer } from '../browser-server.mjs';

const fixture = fileURLToPath(new URL('../../tests/fixtures/open-file.txt', import.meta.url));
const fixtureContents = readFileSync(fixture, 'utf8');

test('opens a local file, displays its decoded result, and preserves input on picker cancellation', async t => {
  const server = await startBrowserServer();
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);

  const button = name => page.getByRole('button', { name, exact: true });
  const input = page.getByRole('textbox', { name: 'Input', exact: true });
  const clear = button('Clear the input');
  const loadedFile = page.getByText('Loaded file: open-file.txt', { exact: true });

  async function pick(files) {
    const chooser = page.waitForEvent('filechooser');
    await button('Load a file').click();
    await (await chooser).setFiles(files);
  }

  await pick(fixture);
  await loadedFile.waitFor();
  assert.equal(await input.inputValue(), fixtureContents);
  assert.equal(await page.locator('#input-encoding').inputValue(), 'Raw bytes');
  const detection = page.getByRole('region', { name: 'What DecodeBox detected' });
  await detection.getByText('Base64', { exact: true }).waitFor({ timeout: 5000 });
  const output = page.getByRole('region', { name: 'Output content' });
  await output.getByText('Hello', { exact: true }).waitFor({ timeout: 5000 });

  // Simulate closing the picker without selecting a file.
  await pick([]);
  assert.equal(await input.inputValue(), fixtureContents);
  assert.equal(await loadedFile.count(), 1);

  await button('Maximise the output group').click();
  await input.waitFor({ state: 'detached' });
  await button('Restore the layout').click();
  await loadedFile.waitFor();

  for (const width of [900, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    if (width === 390) await output.waitFor({ state: 'detached' });
    await loadedFile.waitFor();
    assert.ok(await loadedFile.evaluate(el => {
      const label = el.getBoundingClientRect();
      const pane = el.closest('section').getBoundingClientRect();
      return label.width > 0 && label.left >= pane.left && label.right <= pane.right;
    }), `file name must fit inside the input pane at ${width}px`);
  }

  await button('Output').click();
  await input.waitFor({ state: 'detached' });
  await button('Input').click();
  await loadedFile.waitFor();
  assert.equal(await input.inputValue(), fixtureContents);

  await clear.click();
  await loadedFile.waitFor({ state: 'detached' });
  assert.equal(await input.inputValue(), '');
  await pick(fixture);
  await loadedFile.waitFor();
  assert.equal(await input.inputValue(), fixtureContents);

  await input.fill('keep this input');
  await loadedFile.waitFor({ state: 'detached' });
  await pick([]);
  assert.equal(await input.inputValue(), 'keep this input');
  assert.equal(await loadedFile.count(), 0);

  await pick({ name: 'empty.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(0) });
  const emptyFile = page.getByText('Loaded file: empty.bin', { exact: true });
  await emptyFile.waitFor();
  assert.equal(await input.inputValue(), '');
  assert.ok(await clear.isEnabled());
  await clear.click();
  await emptyFile.waitFor({ state: 'detached' });
  assert.ok(await clear.isDisabled());
});
