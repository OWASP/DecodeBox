import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import sdk from '../../dist/sdk/decodebox.mjs';

const [site, ...args] = process.argv.slice(2);
assert(site, 'Usage: node docs/scripts/check-browser.mjs site [operation.html] [--local-dev] [--single-process]');
const file = args.find(arg => !arg.startsWith('--')) ?? 'from-base64.html';
const bare = new URL('docs', site);
const landing = new URL(bare.href + '/');
const operationPage = new URL('operations/' + file, landing);
await sdk.ready;
const name = sdk.getOperation(file.replace(/\.html$/, ''))?.name;
assert(name, 'Expected a generated SDK operation filename');

for (const query of ['', '?q=a%2Fb&tag=one&tag=two']) {
  const request = new URL(bare.href + query);
  const target = landing.href + query;
  const response = await fetch(request, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
  await response.body?.cancel();
  assert([301, 308].includes(response.status), `${request} returned ${response.status}`);
  const location = response.headers.get('location');
  assert(location, 'Missing Location header');
  assert.equal(new URL(location, request).href, target);
  const direct = await fetch(target, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
  await direct.body?.cancel();
  assert.equal(direct.status, 200, target);
}

const sdkPath = args.includes('--local-dev') ? new URL('sdk-local.js', landing).pathname : '/api.js';
const launchOptions = args.includes('--single-process')
  ? { args: ['--single-process', '--no-zygote'] }
  : { channel: 'chrome' };
const browser = await chromium.launch(launchOptions);
try {
  const page = await browser.newPage({ permissions: ['clipboard-read', 'clipboard-write'] });
  const sdkResponses = [];
  const external = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === landing.origin) return route.continue();
    external.push(url.href);
    return route.abort();
  });
  const errors = [];
  const scripts = new Set();
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => {
    const reason = request.failure()?.errorText;
    if (['stylesheet', 'script'].includes(request.resourceType()) && reason !== 'net::ERR_ABORTED') {
      errors.push(`${reason} ${request.url()}`);
    }
  });
  page.on('response', response => {
    if (new URL(response.url()).pathname === sdkPath) sdkResponses.push(response.status());
    const type = response.request().resourceType();
    if (type !== 'stylesheet' && type !== 'script') return;
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    if (type === 'script' && response.ok()) scripts.add(response.url());
  });
  const query = '?q=a%2Fb&tag=one&tag=two';
  assert.equal((await page.goto(bare.href + query)).status(), 200);
  await page.getByRole('heading', { name: 'DecodeBox Developer Portal' }).waitFor();
  await page.waitForFunction(() => {
    const home = globalThis.document.querySelector('.portal-home');
    return home && globalThis.getComputedStyle(home).display === 'grid';
  });
  assert.equal(page.url(), landing.href + query);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://decodebox.owasp.org/docs/');
  await page.getByRole('link', { name: 'Quick Start', exact: true }).first().click();
  await page.getByRole('heading', { name: 'Quick start', exact: true }).waitFor();
  assert.equal((await page.goto(operationPage.href)).status(), 200);
  const heading = page.getByRole('heading', { name, level: 1, exact: true });
  await heading.waitFor();
  assert.equal((await page.reload()).status(), 200);
  await heading.waitFor();
  assert.equal(page.url(), operationPage.href);
  assert(scripts.size > 0, 'No portal JavaScript loaded');
  assert.deepEqual(errors, []);
  console.log(`Verified portal redirects, styles, scripts, navigation and refresh at ${operationPage.href}`);

  async function open(path, title) {
    const response = await page.goto(new URL(path, landing).href);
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
    await page.waitForFunction(async (value) => (await globalThis.navigator.clipboard.readText()).includes(value), expected);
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
