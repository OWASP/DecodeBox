import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { aliases, archivePathFor } from './sdk-paths.mjs';

const args = process.argv.slice(2);
let release;
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--release') {
    release = args[++i];
    if (!release) throw new Error('--release requires a version or tag.');
  } else {
    positional.push(args[i]);
  }
}

const base = new URL(positional[0]);
const consumer = new URL('__sdk_browser_check__', base).href;
const archivePath = release ? archivePathFor(release) : null;

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const file of ['decodebox.js', 'decodebox.mjs']) {
    const targets = archivePath ? [`${archivePath}/${file}`] : aliases[file];
    for (const path of targets) {
      const url = new URL(path.slice(1), base).href;
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') console.error(url, message.text());
      });
      try {
        // Leave the document charset unspecified to exercise classic-script decoding.
        // Every SDK request, including the extensionless alias, reaches the static host.
        await page.route(consumer, (route) =>
          route.fulfill({ contentType: 'text/html', body: '<title>Consumer</title>' }),
        );
        await page.goto(consumer);
        if (file.endsWith('.js')) await page.addScriptTag({ url });
        const output = await page.evaluate(
          async ({ file, url }) => {
            const sdk = file.endsWith('.mjs') ? (await import(url)).default : globalThis.DecodeBox;
            await sdk.ready;
            return sdk.executeOperation('from-base64', 'SGVsbG8=');
          },
          { file, url },
        );
        assert.equal(output, 'Hello');
      } finally {
        await page.close();
      }
      assert.deepEqual(errors, [], 'Uncaught JavaScript error loading ' + url + ': ' + errors.join('\n'));
      console.log('Chromium loaded', url);
    }
  }
} finally {
  await browser.close();
}
