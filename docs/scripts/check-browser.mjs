import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const [origin, ...flags] = process.argv.slice(2);
assert.ok(origin, 'Usage: node docs/scripts/check-browser.mjs origin [--local-dev] [--single-process]');
const portal = new URL('/docs/', origin);
const sdkPath = flags.includes('--local-dev') ? '/docs/sdk-local.js' : '/api.js';
const launchOptions = flags.includes('--single-process')
  ? { args: ['--single-process', '--no-zygote'] }
  : { channel: 'chrome' };
const browser = await chromium.launch(launchOptions);

try {
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  const sdkResponses = [];
  const external = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === portal.origin && url.pathname === sdkPath) sdkResponses.push(response.status());
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === portal.origin) return route.continue();
    external.push(url.href);
    return route.abort();
  });

  async function open(path, title) {
    const response = await page.goto(new URL(path, portal).href);
    assert.ok(response?.ok(), `Failed to open ${path || '/docs/'}: HTTP ${response?.status()}`);
    await page.getByRole('heading', { name: title, level: 1, exact: true }).waitFor();
  }

  async function expectOutput(expected) {
    const output = page.getByLabel('Output', { exact: true });
    const element = await output.elementHandle();
    await page.waitForFunction(({ element, expected }) =>
      (element.value ?? element.textContent) === expected, { element, expected });
    await element.dispose();
  }

  function button(name) {
    return page.getByRole('button', { name, exact: true });
  }

  async function copy(name, expected) {
    await button(name).click();
    await page.waitForFunction(async (value) => (await navigator.clipboard.readText()).includes(value), expected);
  }

  await open('', 'DecodeBox Developer Portal');
  await page.getByRole('button', { name: /^Search/ }).click();
  await page.getByRole('textbox', { name: 'SearchPanelInput' }).fill('From Base64');
  await page.getByRole('link', { name: /^From Base64$/i }).first().click();
  const reference = page.getByRole('heading', { name: 'From Base64', level: 1, exact: true });
  await reference.waitFor();
  const refreshed = await page.reload();
  assert.ok(refreshed?.ok(), `Search result failed on refresh: ${page.url()} (HTTP ${refreshed?.status()})`);
  await reference.waitFor();

  await open('operations-explorer/', 'Operations Explorer');
  await page.getByLabel('Search operations', { exact: true }).fill('base64');
  const operation = page.getByRole('combobox', { name: 'Operation', exact: true });
  await operation.selectOption({ label: 'From Base64' });
  await page.getByLabel('Input', { exact: true }).fill('SGVsbG8=');
  await button('Run operation').click();
  await expectOutput('Hello');
  await copy('Copy input', 'SGVsbG8=');
  await copy('Copy output', 'Hello');
  await page.getByText('JavaScript example', { exact: true }).click();
  await copy('Copy JavaScript', 'DecodeBox.executeOperation(');
  await page.getByLabel('Remove non-alphabet chars', { exact: true }).uncheck();
  await page.getByLabel('Input', { exact: true }).fill('%%%');
  await button('Run operation').click();
  await page.getByRole('alert').filter({ hasText: /not in this alphabet/ }).waitFor();
  await page.getByLabel('Search operations', { exact: true }).fill('sha-256');
  await operation.selectOption('sha-256');
  await page.getByLabel('Use a file', { exact: true }).setInputFiles({
    name: 'example.txt', mimeType: 'text/plain', buffer: Buffer.from('abc'),
  });
  await button('Run operation').click();
  await expectOutput('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

  await open('detection/', 'Auto Detection Lab');
  await page.getByLabel('Input', { exact: true }).fill('SGVsbG8=');
  await button('Detect').click();
  const results = page.getByRole('region', { name: 'Detection results' });
  await results.getByText(/Base64.*confidence/).waitFor();
  await copy('Copy results', '"id": "from-base64"');
  await copy('Copy JavaScript', 'DecodeBox.detect(');

  await open('encoding-decoding/', 'Encoding & Decoding Lab');
  await page.getByRole('combobox', { name: 'Format', exact: true }).selectOption({ label: 'To Base64' });
  await page.getByLabel('Input', { exact: true }).fill('Hello');
  await button('Encode').click();
  await expectOutput('SGVsbG8=');
  await button('Swap').click();
  assert.equal(await page.getByLabel('Input', { exact: true }).inputValue(), 'SGVsbG8=');
  await button('Decode').click();
  await expectOutput('Hello');

  assert.deepEqual(errors, [], 'Unexpected browser errors');
  assert.deepEqual(external, [], 'Portal attempted to make an external request');
  assert.ok(sdkResponses.includes(200), `Browser did not load ${sdkPath}`);
  console.log(`Verified portal navigation, search, refresh and all three labs using ${sdkPath}.`);
} finally {
  await browser.close();
}
