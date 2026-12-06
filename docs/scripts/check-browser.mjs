import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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

const localDev = args.includes('--local-dev');
const sdkPath = localDev ? new URL('sdk-local.js', landing).pathname : '/api.js';
const launchOptions = args.includes('--single-process')
  ? { args: ['--single-process', '--no-zygote'] }
  : { channel: 'chrome' };
const browser = await chromium.launch(launchOptions);
try {
  const page = await browser.newPage({ permissions: ['clipboard-read', 'clipboard-write'] });
  const sdkResponses = [];
  const unexpectedRequests = [];
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    // Rspack requests compilation of route modules when first opened in development.
    const compile = localDev && request.method() === 'POST' && url.pathname === '/_rspack/lazy/trigger' &&
      request.postData()?.startsWith('lazy-compilation-proxy|');
    if (url.origin === landing.origin && (request.method() === 'GET' || compile)) return route.continue();
    unexpectedRequests.push(url.href);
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
  async function checkPrimaryNav(links) {
    await links.first().waitFor();
    assert.deepEqual(await links.allTextContents(), ['Guides', 'Reference', 'Playgrounds', 'Extensions']);
    assert.ok(await links.evaluateAll(items => items.every(item => {
      const { left, right } = item.getBoundingClientRect();
      return left >= 0 && right <= globalThis.innerWidth;
    })), 'Primary navigation overflows the viewport');
  }
  await checkPrimaryNav(page.locator('.rp-nav-menu--right').getByRole('link'));
  await page.getByRole('link', { name: 'Quick Start', exact: true }).first().click();
  await page.getByRole('heading', { name: 'Quick start', exact: true }).waitFor();
  const sidebar = page.locator('.rp-doc-layout__sidebar');
  await sidebar.getByRole('link', { name: 'SDK Distribution & Versioning' }).click();
  await page.getByRole('heading', { name: 'SDK Distribution & Versioning', level: 1 }).waitFor();
  await page.getByRole('link', { name: 'Reference', exact: true }).click();
  const article = page.getByRole('main');
  await article.getByRole('link', { name: 'executeOperation', exact: true }).click();
  await article.getByRole('heading', { name: 'Example', exact: true }).waitFor();
  await article.getByRole('link', { name: 'DecodeBoxError', exact: true }).click();
  await article.getByRole('cell', { name: 'OPERATION_FAILED', exact: true }).waitFor();
  await sidebar.getByRole('link', { name: 'Operation Catalogue' }).click();
  await page.getByRole('heading', { name: 'Operation Catalogue', level: 1 }).waitFor();
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('heading', { name: 'Extensions', level: 1 }).waitFor();
  await article.getByRole('link', { name: 'Documentation', exact: true }).click();
  await article.getByRole('heading', { name: 'Installation', exact: true }).waitFor();
  await sidebar.getByRole('link', { name: 'Overview', exact: true }).click();
  await sidebar.getByRole('link', { name: 'ZAP Add-on', exact: true }).click();
  await article.getByRole('heading', { name: 'ZAP Add-on', level: 1 }).waitFor();
  assert.equal((await page.goto(new URL('extensions/zap/', landing).href)).status(), 200);
  await article.getByRole('heading', { name: 'ZAP Add-on', level: 1 }).waitFor();
  // Keep the published GraalJS bookmark useful after moving the tool-specific notes.
  await page.goto(new URL('guide/graaljs.html#zap', landing).href);
  await page.locator('h2#zap').waitFor();
  await article.getByRole('link', { name: 'ZAP Add-on guide', exact: true }).click();
  await article.getByRole('heading', { name: 'Script Console', exact: true }).waitFor();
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
    await page.waitForFunction(async value => (await globalThis.navigator.clipboard.readText()) === value, expected);
  }

  const input = page.getByLabel('Input', { exact: true });
  const alert = page.getByRole('alert');
  const example = page.locator('.sdk-example pre');

  async function checkHomepage() {
    assert.equal(await page.locator('h1').count(), 1, 'Homepage must have exactly one primary H1');
    const sample = page.locator('.portal-sample pre');
    await sample.waitFor();
    assert.match(await sample.textContent(),
      /DecodeBox\.executeOperation\(\s*"from-base64",\s*"SGVsbG8="/);
    assert.match(await page.locator('.portal-sample figcaption').textContent(), /already loaded/);

    assert.equal(await page.locator('.portal-card h3').count(), 8, 'Expected eight card headings');
    const cards = await page.locator('.portal-card h3 a').evaluateAll(links => links
      .filter(link => link.getAttribute('href') !== '#')
      .map(link => [link.textContent.trim(), link.getAttribute('href')]));
    assert.deepEqual(cards, [
      ['Integration Guides', '/docs/guide/'],
      ['SDK API Reference', '/docs/sdk-reference/'],
      ['Operation Catalogue', '/docs/operations/'],
      ['SDK Distribution', '/docs/guide/sdk-distribution.html'],
      ['Operations Explorer', '/docs/operations-explorer/'],
      ['Format Detection Lab', '/docs/detection/'],
      ['Encoding & Decoding Lab', '/docs/encoding-decoding/'],
      ['ZAP Add-on', '/docs/extensions/zap/'],
    ]);
    assert.deepEqual(await page.locator('.portal-actions a').evaluateAll(links =>
      links.map(link => [link.textContent.trim(), link.getAttribute('href')])), [
      ['Quick Start', '/docs/guide/quick-start.html'],
      ['SDK API Reference', '/docs/sdk-reference/'],
      ['Open DecodeBox', 'https://decodebox.owasp.org/'],
    ]);
    for (const [name, expected] of [
      ['Browse the Playgrounds', '/docs/playgrounds/'],
      ['Explore all playgrounds', '/docs/playgrounds/'],
      ['Extensions overview', '/docs/extensions/'],
      ['Repository', 'https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/'],
      ['Releases', 'https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/releases'],
    ]) {
      const link = page.getByRole('link', { name, exact: true });
      assert.equal(await link.count(), 1, `Expected one ${name} link on the homepage`);
      assert.equal(await link.getAttribute('href'), expected, name);
    }
    assert.deepEqual(await page.locator('.portal-home a[href^="/"]').evaluateAll(links =>
      links.map(link => link.getAttribute('href')).filter(href => !href.startsWith('/docs/'))), [],
    'Homepage links bypass the /docs/ base');

    // Contrast of card and hero text, measured in both themes.
    const contrast = selector => page.evaluate(selector => {
      const parse = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
      const luminance = rgb => {
        const [r, g, b] = rgb.map(channel => {
          const c = channel / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const background = node => {
        for (let current = node; current; current = current.parentElement) {
          const value = globalThis.getComputedStyle(current).backgroundColor;
          if (value && !/rgba?\(0, 0, 0, 0\)|transparent/.test(value)) return parse(value);
        }
        return [255, 255, 255];
      };
      return [...globalThis.document.querySelectorAll(selector)].map(node => {
        const tones = [luminance(parse(globalThis.getComputedStyle(node).color)),
          luminance(background(node))].sort((a, b) => b - a);
        return (tones[0] + 0.05) / (tones[1] + 0.05);
      });
    }, selector);

    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      await page.waitForFunction(dark => globalThis.document.documentElement.classList.contains('dark') === dark, theme === 'dark');
      for (const selector of ['.portal-hero-copy h1', '.portal-hero-copy p', '.portal-card h3 a', '.portal-card p']) {
        for (const ratio of await contrast(selector)) {
          assert.ok(ratio >= 4.5, `${selector} contrast is ${ratio.toFixed(2)}:1 in ${theme} theme`);
        }
      }
    }
    await page.emulateMedia({ colorScheme: 'light' });

    // Layout must fit the viewport without clipping or a horizontal scrollbar.
    for (const width of [320, 360, 390, 430, 640, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflowing = await page.evaluate(() => {
        const limit = globalThis.document.documentElement.clientWidth;
        const nodes = globalThis.document.querySelectorAll(
          '.portal-home h1, .portal-home h2, .portal-home h3, .portal-home p, ' +
          '.portal-home a, .portal-home li, .portal-card, .portal-sample');
        return [...nodes].filter(node => {
          const { left, right, width: nodeWidth } = node.getBoundingClientRect();
          return nodeWidth > 1 && (left < -0.5 || right > limit + 0.5);
        }).map(node => `${node.tagName} "${node.textContent.trim().slice(0, 30)}"`);
      });
      assert.deepEqual(overflowing, [], `Homepage content overflows at ${width}px`);
      assert.ok(await page.evaluate(() =>
        globalThis.document.documentElement.scrollWidth <=
        globalThis.document.documentElement.clientWidth + 1), `Homepage scrolls horizontally at ${width}px`);
    }
    await page.setViewportSize({ width: 1280, height: 720 });

    // Each homepage fragment must resolve to one visible element that stays in the document flow.
    const fragments = [
      ['-1', 'Operation Catalogue'],
      ['-2', 'Extensions'],
      ['-3', 'Hosted SDK'],
      ['-4', 'Operations Explorer'],
      ['-5', 'Format Detection Lab'],
      ['-6', 'Encoding & Decoding Lab'],
      ['documentation', 'Documentation'],
      ['interactive-playgrounds', 'Interactive Playgrounds'],
      ['extensions', 'Extensions'],
      ['hosted-sdk', 'Hosted SDK'],
    ];
    for (const [id, destination] of fragments) {
      const target = page.locator(`[id="${id}"]`);
      assert.equal(await target.count(), 1, `Expected exactly one homepage anchor #${id}`);
      assert(await target.evaluate((node, text) => {
        const heading = node.matches('h1, h2, h3, h4') ? node : node.querySelector('h1, h2, h3, h4');
        // Generated headings start with their own permalink, which renders as a leading '#'.
        return heading?.textContent.replace(/^#+/, '').trim().startsWith(text) ?? false;
      }, destination), `Homepage anchor #${id} does not lead to ${destination}`);
      const box = await target.evaluate(node => {
        const style = globalThis.getComputedStyle(node);
        const { width, height } = node.getBoundingClientRect();
        return {
          display: style.display,
          visibility: style.visibility,
          opacity: Number(style.opacity),
          position: style.position,
          width,
          height,
        };
      });
      assert.notEqual(box.display, 'none', `Homepage anchor #${id} is hidden`);
      assert.notEqual(box.visibility, 'hidden', `Homepage anchor #${id} is hidden`);
      assert.ok(box.opacity > 0, `Homepage anchor #${id} is transparent`);
      assert.ok(box.width > 0 && box.height > 0, `Homepage anchor #${id} has no layout box`);
      assert.ok(!['absolute', 'fixed'].includes(box.position),
        `Homepage anchor #${id} is removed from the document flow`);
    }
    for (const [id] of fragments) {
      const response = await page.goto(`${landing.href}#${id}`);
      assert.ok(!response || response.ok(), `#${id} failed to load: HTTP ${response?.status()}`);
      assert.equal(new URL(page.url()).hash, `#${id}`);
      await page.waitForFunction(anchor => {
        const node = globalThis.document.getElementById(anchor);
        if (!node) return false;
        const { top, bottom } = node.getBoundingClientRect();
        return top < globalThis.innerHeight && bottom > 0;
      }, id);
    }
  }

  await open('', 'DecodeBox Developer Portal');
  await checkHomepage();
  await page.getByRole('button', { name: /^Search/ }).click();
  await page.getByRole('textbox', { name: 'SearchPanelInput' }).fill('From Base64');
  await page.getByRole('link', { name: /^From Base64$/i }).first().click();
  const reference = page.getByRole('heading', { name: 'From Base64', level: 1, exact: true });
  await reference.waitFor();
  const refreshed = await page.reload();
  assert.ok(refreshed?.ok(), `Search result failed on refresh: ${page.url()} (HTTP ${refreshed?.status()})`);
  await reference.waitFor();

  await open('operations-explorer/', 'Operations Explorer');
  const search = page.getByLabel('Search operations', { exact: true });
  const operation = page.getByRole('combobox', { name: 'Operation', exact: true });
  const run = button('Run operation');
  await search.fill('no-such-operation');
  await page.getByText('0 operations', { exact: true }).waitFor();
  await search.fill('atob base64');
  await operation.selectOption({ label: 'From Base64' });
  assert.equal(await operation.locator('optgroup').getAttribute('label'), 'Data format');
  const link = page.getByRole('link', { name: 'Operation reference', exact: true });
  assert.equal(await link.getAttribute('href'), new URL('operations/from-base64.html', landing).pathname);
  await input.fill('SGVsbG8=');
  const sdkUrl = new URL(sdkPath, landing).href;
  const sdkScript = page.locator('script[src="' + sdkPath + '"]');
  await page.route(sdkUrl, route => route.abort('aborted'), { times: 1 });
  await run.click();
  await alert.filter({ hasText: 'Could not load' }).waitFor();
  await page.route(sdkUrl, route => route.fulfill({
    contentType: 'application/javascript', body: 'globalThis.DecodeBox = {};',
  }), { times: 1 });
  await run.click();
  await alert.filter({ hasText: 'did not initialize' }).waitFor();
  assert.equal(await sdkScript.count(), 0);
  await run.click();
  await expectOutput('Hello');
  assert.equal(await page.evaluate(() => globalThis.DecodeBox.buildId), sdk.buildId);
  await copy('Copy input', 'SGVsbG8=');
  await copy('Copy output', 'Hello');
  await page.getByText('JavaScript example', { exact: true }).click();
  assert.match(await example.textContent(), /DecodeBox\.executeOperation\(/);
  await copy('Copy JavaScript', await example.textContent());
  await page.getByLabel('Remove non-alphabet chars', { exact: true }).uncheck();
  await input.fill('%%%');
  await run.click();
  await alert.filter({ hasText: /not in this alphabet/ }).waitFor();

  await search.fill('');
  await operation.selectOption('xor');
  await input.fill('A');
  await page.getByLabel('Key format').selectOption('Base64');
  await page.getByLabel('Key', { exact: true }).fill('Aw==');
  await run.click();
  await expectOutput('B');
  assert.match(await example.textContent(), /"format": "Base64"/);

  await operation.selectOption('comment');
  await page.getByText(/This operation controls a recipe/).waitFor();
  const markup = '</script><img id="injected" src="x">';
  await page.getByLabel('Text', { exact: true }).fill(markup);
  await input.fill(markup);
  await run.click();
  await expectOutput(markup);
  assert.equal(await page.locator('#injected').count(), 0);
  assert.ok(!(await example.textContent()).includes('</script>'));

  await search.fill('sha-256');
  await operation.selectOption('sha-256');
  const upload = buffer => page.getByLabel('Use a file', { exact: true }).setInputFiles({
    name: 'example.txt', mimeType: 'text/plain', buffer,
  });
  await upload(Buffer.from('abc'));
  assert(await input.isDisabled());
  assert.match(await example.textContent(), /const file = document\.querySelector/);
  assert.match(await example.textContent(), /await file\.arrayBuffer\(\)/);
  await run.click();
  await expectOutput('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const limit = sdk.capabilities().maxInputLength;
  const boundary = Buffer.alloc(limit, 97);
  await upload(boundary);
  await run.click();
  await expectOutput(createHash('sha256').update(boundary).digest('hex'));
  await upload(Buffer.alloc(limit + 1));
  await run.click();
  await alert.filter({ hasText: 'File exceeds the SDK input limit' }).waitFor();
  await expectOutput('');
  await button('Clear file').click();
  assert(await input.isEnabled());
  assert.equal(await input.inputValue(), markup);
  assert.equal(await sdkScript.count(), 1);

  await open('detection/', 'Format Detection Lab');
  const detect = button('Detect');
  assert(await detect.isDisabled());
  await input.fill('SGVsbG8=');
  await detect.click();
  const results = page.getByRole('region', { name: 'Detection results' });
  await results.getByText(/Base64.*% confidence/).click();
  await results.getByText('Hello', { exact: true }).waitFor();
  await results.locator('li strong').first().waitFor();
  await results.getByText('Raw SDK result').click();
  const raw = await results.locator(':scope > details pre').textContent();
  assert(JSON.parse(raw).some(candidate => candidate.id === 'from-base64'));
  await copy('Copy input', 'SGVsbG8=');
  await copy('Copy results', raw);
  const detectExample = page.getByRole('region', { name: 'JavaScript example' }).locator('pre');
  assert.match(await detectExample.textContent(), /DecodeBox\.detect\("SGVsbG8="\)/);
  await copy('Copy JavaScript', await detectExample.textContent());
  await input.fill('!');
  assert.equal(await results.locator('li').count(), 0);
  await detect.click();
  await results.getByText('No formats detected.').waitFor();
  await copy('Copy results', '[]');
  await input.fill('41424344');
  await detect.click();
  await results.getByText(/candidates found/).waitFor();
  assert(await results.locator('li summary').count() > 1);
  await input.fill('x'.repeat(limit + 1));
  assert.match(await detectExample.textContent(), /textarea\[name=input\]/);
  await detect.click();
  await alert.filter({ hasText: 'exceeds limit' }).waitFor();

  await open('encoding-decoding/', 'Encoding & Decoding Lab');
  const format = page.getByRole('combobox', { name: 'Format', exact: true });
  const encode = button('Encode');
  const decode = button('Decode');
  const swap = button('Swap');
  await format.selectOption({ label: 'To Base64' });
  await input.fill('Hello');
  await encode.click();
  await expectOutput('SGVsbG8=');
  await swap.click();
  assert.equal(await input.inputValue(), 'SGVsbG8=');
  await decode.click();
  await expectOutput('Hello');
  await swap.click();

  await format.selectOption('to-base');
  const radix = page.getByLabel('Radix');
  assert.equal(await radix.inputValue(), '36');
  await input.fill('255');
  for (const invalid of ['', '1', '37']) {
    await radix.fill(invalid);
    assert.equal(await radix.evaluate(field => field.checkValidity()), false);
    await encode.click();
    await expectOutput('');
    assert.equal(await example.count(), 0);
  }
  await radix.fill('16');
  await encode.click();
  await expectOutput('ff');
  await swap.click();
  assert.equal(await format.inputValue(), 'from-base');
  assert.equal(await radix.inputValue(), '16');
  await decode.click();
  await expectOutput('255');
  await swap.click();

  await format.selectOption('to-bech32');
  await page.getByLabel('Input format').selectOption('Hex');
  await input.fill('4142');
  await encode.click();
  await expectOutput('bc1g9pqpqva22');
  await swap.click();
  assert.equal(await page.getByLabel('Output format').inputValue(), 'Hex');
  await decode.click();
  await expectOutput('4142');
  await swap.click();

  await format.selectOption('to-nato');
  await input.fill('A');
  await encode.click();
  await expectOutput('Alfa');
  assert.equal(await swap.count(), 0);
  await format.selectOption('parity-bit');
  const direction = page.getByLabel('Direction');
  assert(await direction.isDisabled());
  assert.equal(await direction.inputValue(), 'Encode');
  await encode.click();
  await expectOutput('001000001');
  await page.getByRole('radio', { name: 'Decode' }).check();
  assert.equal(await format.inputValue(), 'parity-bit');
  assert.equal(await input.inputValue(), 'A');
  assert.equal(await direction.inputValue(), 'Decode');
  await expectOutput('');
  await input.fill('001000001');
  await decode.click();
  await expectOutput('OK: A');
  assert.equal(await swap.count(), 0);

  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('button', { name: 'mobile hamburger' }).click();
  await checkPrimaryNav(page.locator('.rp-nav-screen--open a.rp-nav-screen-menu-item'));
  await page.getByRole('link', { name: 'Playgrounds', exact: true }).click();
  await page.getByRole('heading', { name: 'Playgrounds', level: 1 }).waitFor();
  await button('Menu').click();
  await sidebar.getByRole('link', { name: 'Operations Explorer' }).click();
  await page.getByRole('heading', { name: 'Operations Explorer', level: 1 }).waitFor();
  await page.locator('html.dark').waitFor();
  await search.focus();
  await page.keyboard.press('Tab');
  assert(await operation.evaluate(field => field.matches(':focus-visible') &&
    parseFloat(globalThis.getComputedStyle(field).outlineWidth) > 0));
  await operation.selectOption('to-base64');
  const longInput = 'X'.repeat(500);
  await input.fill(longInput);
  await run.click();
  await expectOutput(Buffer.from(longInput).toString('base64'));
  await page.getByText('JavaScript example', { exact: true }).click();
  assert(await page.locator('.sdk-tool').evaluate(tool =>
    [...tool.querySelectorAll('input, select, textarea, button, pre')].every(field => {
      const { left, right } = field.getBoundingClientRect();
      return left >= 0 && right <= globalThis.innerWidth;
    })), 'Playground controls overflow the mobile viewport');
  await page.evaluate(() => {
    globalThis.navigator.clipboard.writeText = () => Promise.reject(new Error('Permission denied'));
  });
  await button('Copy output').click();
  await page.getByText('Copy failed', { exact: true }).waitFor();

  assert.deepEqual(errors, [], 'Unexpected browser errors');
  assert.deepEqual(unexpectedRequests, [], 'Portal attempted an external request or upload');
  assert.ok(sdkResponses.includes(200), `Browser did not load ${sdkPath}`);
  console.log(`Verified portal navigation, search, refresh and all three labs using ${sdkPath}.`);
} finally {
  await browser.close();
}
