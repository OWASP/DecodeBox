/* global document */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const fixture = fileURLToPath(new URL('../../tests/fixtures/open-file.txt', import.meta.url));
const fixtureContents = readFileSync(fixture, 'utf8');

test('opens a local file, displays its decoded result, and preserves input on picker cancellation', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  t.after(() => server.close());
  await server.listen();

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);

  const input = page.getByRole('textbox', { name: 'Input', exact: true });
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles(fixture);

  await page.waitForFunction(expected => document.querySelector('textarea[aria-label="Input"]')?.value === expected, fixtureContents);
  assert.equal(await input.inputValue(), fixtureContents);
  const loadedFile = page.getByText('Loaded file: open-file.txt');
  await loadedFile.waitFor();

  const detection = page.getByRole('region', { name: 'What DecodeBox detected' });
  await detection.getByText('Base64', { exact: true }).waitFor({ timeout: 5000 });
  const output = page.getByRole('region', { name: 'Output content' });
  await output.getByText('Hello', { exact: true }).waitFor({ timeout: 5000 });

  await input.fill('keep this input');
  await loadedFile.waitFor({ state: 'detached' });
  await fileInput.setInputFiles([]);

  assert.equal(await input.inputValue(), 'keep this input');
  assert.equal(await loadedFile.count(), 0);

  await page.getByRole('button', { name: 'Clear the input' }).click();
  await loadedFile.waitFor({ state: 'detached' });
  await fileInput.setInputFiles(fixture);
  await page.waitForFunction(expected => document.querySelector('textarea[aria-label="Input"]')?.value === expected, fixtureContents);
  assert.equal(await input.inputValue(), fixtureContents);
  await loadedFile.waitFor();
});
