import { readdir, readFile } from 'node:fs/promises';
import { extname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { argumentCells } from './operation-arguments.mjs';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const portal = join(dist, 'docs');
const base = '/docs/';
const site = 'https://decodebox.owasp.org';
const files = new Set(await readdir(dist, { recursive: true, withFileTypes: true })
  .then(entries => entries.filter(entry => entry.isFile())
    .map(entry => relative(dist, join(entry.parentPath, entry.name)).split(sep).join('/'))));
const errors = new Set();
const fragments = { total: 0, samePage: 0, crossPage: 0 };
// Fragment targets are cached per generated page, so a destination linked from many pages is parsed once.
const anchors = new Map();
const windowSettings = {
  disableCSSFileLoading: true,
  disableIframePageLoading: true,
  disableJavaScriptEvaluation: true,
  disableJavaScriptFileLoading: true,
};

function routeFile(path) {
  const name = path.replace(/^\/+|\/+$/g, '');
  const index = posix.join(name, 'index.html');
  const candidates = path.endsWith('/') ? [index] : [name, `${name}.html`, index];
  return candidates.find(candidate => files.has(candidate));
}

function operationId(file) {
  const match = /^docs\/operations\/(.+?)(?:\/index)?\.html$/.exec(file);
  return match?.[1];
}

function collectAnchors(document) {
  // Named anchors are linkable too, although this portal only generates id targets.
  return {
    ids: new Set([...document.querySelectorAll('[id]')].map(node => node.getAttribute('id'))),
    names: new Set([...document.querySelectorAll('a[name]')].map(node => node.getAttribute('name'))),
  };
}

async function anchorsOf(file) {
  const cached = anchors.get(file);
  if (cached) return cached;
  const window = new Window({ settings: windowSettings });
  try {
    const html = await readFile(resolve(dist, file), 'utf8');
    const document = new window.DOMParser().parseFromString(html, 'text/html');
    const found = collectAnchors(document);
    anchors.set(file, found);
    return found;
  } finally {
    await window.close();
  }
}

// Returns null when no element is required, false for an unreadable fragment, otherwise the target id.
function fragmentOf(hash) {
  if (!hash || hash === '#') return null;
  let value = hash.slice(1);
  // Browser text fragments address page text, not an element, so only the leading id applies.
  const directive = value.indexOf(':~:');
  if (directive !== -1) value = value.slice(0, directive);
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return false;
  }
}

async function checkReference({ file, path, raw, asset }) {
  let target;
  let targetPath;
  try {
    target = new URL(raw, new URL(path, site));
    if (target.origin !== site) return;
    targetPath = decodeURIComponent(target.pathname);
  } catch {
    errors.add(`${file}: malformed ${asset ? 'asset' : 'link'} ${raw}`);
    return;
  }
  if (asset && targetPath !== '/api.js' && !targetPath.startsWith(base)) {
    errors.add(`${file}: asset is outside ${base}: ${raw}`);
  }
  const targetFile = routeFile(targetPath);
  if (!targetFile) {
    errors.add(`${file}: missing ${asset ? 'asset' : 'link target'} ${raw}`);
    return;
  }
  if (asset) return;
  const fragment = fragmentOf(target.hash);
  if (fragment === false) {
    errors.add(`${file}: malformed fragment in ${raw}`);
    return;
  }
  if (fragment === null) return;
  const found = await anchorsOf(targetFile);
  if (found.ids.has(fragment) || found.names.has(fragment)) {
    fragments.total += 1;
    if (targetFile === file) fragments.samePage += 1;
    else fragments.crossPage += 1;
    return;
  }
  // Browsers treat an unresolved #top as the start of the document rather than an error.
  if (fragment.toLowerCase() === 'top') return;
  errors.add(`${file}: missing fragment #${fragment} from ${raw} in ${targetFile}`);
}

async function checkMarkup(file, path, operation) {
  const references = [];
  const window = new Window({ settings: windowSettings });
  try {
    const html = await readFile(resolve(dist, file), 'utf8');
    const document = new window.DOMParser().parseFromString(html, 'text/html');
    anchors.set(file, collectAnchors(document));
    if (operation) {
      const rows = [...document.querySelectorAll('table tbody tr')];
      if (rows.length !== operation.args.length) errors.add(`${file}: wrong argument count`);
      for (const [i, arg] of operation.args.entries()) {
        const cells = [...(rows[i]?.querySelectorAll('td') ?? [])].map(cell => cell.textContent);
        const expected = argumentCells(arg);
        if (cells.length !== expected.length || expected.some((value, j) => value !== cells[j])) {
          errors.add(`${file}: rendered argument differs from SDK metadata: ${arg.name}`);
        }
      }
    }
    for (const node of document.querySelectorAll('a[href], link[href], script[src], img[src], source[src]')) {
      const raw = node.getAttribute('href') ?? node.getAttribute('src');
      if (!raw) continue;
      const asset = node.localName !== 'a' && node.getAttribute('rel') !== 'canonical';
      references.push({ file, path, raw, asset });
    }
  } finally {
    await window.close();
  }
  return references;
}

// Fragments kept from the previous homepage, which emitted them from link-only headings.
const legacyHomepageFragments = [
  ['-1', 'Operation Catalogue'],
  ['-2', 'Extensions'],
  ['-3', 'Hosted SDK'],
  ['-4', 'Operations Explorer'],
  ['-5', 'Format Detection Lab'],
  ['-6', 'Encoding & Decoding Lab'],
];
const homepageFragments = [
  ...legacyHomepageFragments,
  ['documentation', 'Documentation'],
  ['interactive-playgrounds', 'Interactive Playgrounds'],
  ['extensions', 'Extensions'],
  ['hosted-sdk', 'Hosted SDK'],
];
// Headings that other pages and external bookmarks link to by id.
const namedFragments = [
  ['docs/extensions/index.html', 'available-now'],
  ['docs/extensions/index.html', 'possible-future-integrations'],
  ['docs/extensions/index.html', 'built-an-extension'],
  ['docs/guide/index.html', 'getting-started'],
  ['docs/guide/graaljs.html', 'zap'],
  ['docs/operations/index.html', 'operation-reference'],
];

async function checkHomepageFragments() {
  const file = 'docs/index.html';
  const window = new Window({ settings: windowSettings });
  try {
    const html = await readFile(resolve(dist, file), 'utf8');
    const document = new window.DOMParser().parseFromString(html, 'text/html');
    for (const [id, destination] of homepageFragments) {
      const nodes = document.querySelectorAll(`[id="${id}"]`);
      if (nodes.length !== 1) {
        errors.add(`${file}: expected one #${id} targeting ${destination}, found ${nodes.length}`);
        continue;
      }
      const node = nodes[0];
      const heading = node.matches('h1, h2, h3, h4') ? node : node.querySelector('h1, h2, h3, h4');
      // Generated headings start with their own permalink, which renders as a leading '#'.
      if (!heading?.textContent.replace(/^#+/, '').trim().startsWith(destination)) {
        errors.add(`${file}: #${id} does not target ${destination}`);
      }
    }
  } finally {
    await window.close();
  }
  for (const [page, id] of namedFragments) {
    const found = await anchorsOf(page);
    if (!found.ids.has(id)) errors.add(`${page}: missing named fragment #${id}`);
  }
}

async function checkBuild() {
  const { default: sdk } = await import(new URL('../../dist/sdk/decodebox.mjs', import.meta.url));
  await sdk.ready;
  const operations = new Map(sdk.listOperations().map(operation => [operation.id, operation]));
  for (const path of [base, `${base}operations/`, `${base}sdk-reference/`]) {
    if (!routeFile(path) && !routeFile(path.slice(0, -1))) errors.add(`Missing route ${path}`);
  }
  for (const id of operations.keys()) {
    if (!routeFile(`${base}operations/${id}`)) errors.add(`Missing operation page for ${id}`);
  }

  const htmlFiles = [...files].filter(file => file.startsWith('docs/') && extname(file) === '.html');
  const references = [];
  for (const file of htmlFiles) {
    const id = operationId(file);
    if (id && id !== 'index' && !operations.has(id)) errors.add(`Unexpected operation page ${file}`);

    const path = file.endsWith('/index.html') ? `/${posix.dirname(file)}/` : `/${file}`;
    references.push(...await checkMarkup(file, path, operations.get(id)));
  }
  for (const reference of references) await checkReference(reference);

  for (const file of files) {
    if (!file.startsWith('docs/') || extname(file) !== '.css') continue;
    const css = await readFile(resolve(dist, file), 'utf8');
    for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)/gi)) {
      const raw = match[1] ?? match[2] ?? match[3];
      if (raw && !raw.startsWith('#')) await checkReference({ file, path: `/${file}`, raw, asset: true });
    }
  }

  await checkHomepageFragments();

  if (errors.size) throw new Error([...errors].sort().join('\n'));
  console.log(`Verified ${htmlFiles.length} pages, ${operations.size} SDK operations and ${fragments.total} internal fragments ` +
    `(${fragments.samePage} same-page, ${fragments.crossPage} cross-page, ` +
    `${legacyHomepageFragments.length} legacy homepage ids) in ${portal}.`);
}

await checkBuild();
