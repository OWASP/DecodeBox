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

function checkReference(file, path, raw, asset) {
  const target = new URL(raw, new URL(path, site));
  if (target.origin !== site) return;
  const targetPath = decodeURIComponent(target.pathname);
  if (asset && targetPath !== '/api.js' && !targetPath.startsWith(base)) {
    errors.add(`${file}: asset is outside ${base}: ${raw}`);
  }
  if (!routeFile(targetPath)) errors.add(`${file}: missing ${asset ? 'asset' : 'link target'} ${raw}`);
}

async function checkMarkup(file, path, operation) {
  const window = new Window({ settings: {
    disableCSSFileLoading: true,
    disableIframePageLoading: true,
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
  } });
  try {
    const html = await readFile(resolve(dist, file), 'utf8');
    const document = new window.DOMParser().parseFromString(html, 'text/html');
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
      if (!raw || raw.startsWith('#')) continue;
      const asset = node.localName !== 'a' && node.getAttribute('rel') !== 'canonical';
      checkReference(file, path, raw, asset);
    }
  } finally {
    await window.close();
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
  for (const file of htmlFiles) {
    const id = operationId(file);
    if (id && id !== 'index' && !operations.has(id)) errors.add(`Unexpected operation page ${file}`);

    const path = file.endsWith('/index.html') ? `/${posix.dirname(file)}/` : `/${file}`;
    await checkMarkup(file, path, operations.get(id));
  }

  for (const file of files) {
    if (!file.startsWith('docs/') || extname(file) !== '.css') continue;
    const css = await readFile(resolve(dist, file), 'utf8');
    for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)/gi)) {
      const raw = match[1] ?? match[2] ?? match[3];
      if (raw && !raw.startsWith('#')) checkReference(file, `/${file}`, raw, true);
    }
  }

  if (errors.size) throw new Error([...errors].sort().join('\n'));
  console.log(`Verified ${htmlFiles.length} pages and ${operations.size} SDK operations in ${portal}.`);
}

await checkBuild();
