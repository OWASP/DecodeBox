import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

let server;
let browser;
before(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

const gzip = gzipSync('World');
const corrupted = Buffer.from(gzip);
corrupted[corrupted.length - 8] ^= 1; // Flip a bit in the CRC, leaving the payload intact.

const cases = [
  {
    name: 'From Base64',
    steps: ['From Base64'],
    failingStep: 1,
    valid: 'SGVsbG8=',
    malformed: 'V29yb',
    corrected: 'V29ybGQ=',
    reason: /incomplete Base64/i,
  },
  {
    name: 'From Hex',
    steps: ['From Hex'],
    failingStep: 1,
    valid: '48 65 6c 6c 6f',
    malformed: '57 6f 7z 6c 64',
    corrected: '57 6f 72 6c 64',
    reason: /hex digits/i,
  },
  {
    name: 'From Base64 → Gunzip (fails on Step 1)',
    steps: ['From Base64', 'Gunzip'],
    failingStep: 1,
    valid: gzipSync('Hello').toString('base64'),
    malformed: 'V29yb',
    corrected: gzip.toString('base64'),
    reason: /incomplete Base64/i,
  },
  {
    name: 'From Base64 → Gunzip (fails on Step 2)',
    steps: ['From Base64', 'Gunzip'],
    failingStep: 2,
    valid: gzipSync('Hello').toString('base64'),
    malformed: corrupted.toString('base64'),
    corrected: gzip.toString('base64'),
    reason: /not valid gzip/i,
  },
];

for (const { name: caseName, steps, failingStep, valid, malformed, corrected, reason } of cases) {
  test(`${caseName} reports malformed input and recovers after editing`, async t => {
    const page = await browser.newPage();
    t.after(() => page.close());
    await page.goto(server.resolvedUrls.local[0]);

    const operations = page.getByRole('region', { name: 'Operations' });
    for (const name of steps) {
      await operations.getByRole('searchbox').fill(name);
      await operations.getByRole('button', { name, exact: true }).click();
    }

    const input = page.getByRole('textbox', { name: 'Input', exact: true });
    const output = page.getByRole('region', { name: 'Output content' });
    const result = output.locator('pre');
    const failure = output.getByRole('alert');

    await input.fill(valid);
    await result.filter({ hasText: /^Hello$/ }).waitFor();

    await input.fill(malformed);
    await failure.waitFor();
    const message = await failure.innerText();
    assert.ok(message.includes(`Step ${failingStep} (${steps[failingStep - 1]}) failed`), message);
    assert.match(message, reason);
    assert.equal(await input.inputValue(), malformed);
    assert.equal(await input.isEditable(), true);
    assert.equal(await result.count(), 0);
    assert.doesNotMatch(await output.innerText(), /Hello/);

    await input.fill(corrected);
    await result.filter({ hasText: /^World$/ }).waitFor();
    assert.equal(await failure.count(), 0);
    assert.deepEqual(await page.pageErrors(), []);
  });
}
