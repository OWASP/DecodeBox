import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import sdk from '../../dist/sdk/decodebox.mjs';

const [site, file = 'from-base64.html'] = process.argv.slice(2);
const bare = new URL('docs', site);
const landing = new URL(bare.href + '/');
const operation = new URL('operations/' + file, landing);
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

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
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
  assert.equal((await page.goto(operation.href)).status(), 200);
  const heading = page.getByRole('heading', { name, level: 1, exact: true });
  await heading.waitFor();
  assert.equal((await page.reload()).status(), 200);
  await heading.waitFor();
  assert.equal(page.url(), operation.href);
  assert(scripts.size > 0, 'No portal JavaScript loaded');
  assert.deepEqual(errors, []);
  console.log(`Verified portal redirects, styles, scripts, navigation and refresh at ${operation.href}`);
} finally {
  await browser.close();
}
