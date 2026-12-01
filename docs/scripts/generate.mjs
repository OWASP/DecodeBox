import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Application } from 'typedoc';

const site = new URL('../content/', import.meta.url);
const dist = new URL('../../dist/', import.meta.url);
const generated = new URL('../generated/', import.meta.url);
const destinations = ['operations/', 'sdk-reference/', 'public/'].map((path) => new URL(path, site));

for (const directory of [...destinations, generated]) {
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
}

const sdk = await import(new URL('sdk/decodebox.mjs', dist));
await sdk.ready;

const field = (value) => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('{', '&#123;').replaceAll('}', '&#125;').replaceAll('|', '&#124;')
  .replaceAll('`', '&#96;').replace(/\r?\n/g, ' ');

const [operationsDir, referenceDir, publicDir] = destinations;
const operations = sdk.listOperations().sort((a, b) => a.name.localeCompare(b.name, 'en'));
const categories = new Map();
const ids = new Set();

for (const operation of operations) {
  const { id, name, category, description, aliases, args } = operation;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || ids.has(id) || id === 'index') {
    throw new Error('Invalid or duplicate operation ID: ' + id);
  }
  ids.add(id);
  if (!name || !category || !description || !Array.isArray(aliases) || !Array.isArray(args)) {
    throw new Error('Incomplete operation metadata: ' + id);
  }
  const list = categories.get(category) ?? [];
  list.push({ text: name, link: '/operations/' + id });
  categories.set(category, list);
  const lines = [
    '---', 'title: ' + JSON.stringify(name), '---', '', '# ' + field(name), '',
    field(description), '', '- ID: `' + id + '`', '- Category: ' + field(category),
  ];
  if (aliases.length) lines.push('- Aliases: ' + aliases.map(field).join(', '));
  if (operation.isFlowControl) lines.push('- Flow-control operation. Use it as part of a recipe.');
  if (args.length) {
    lines.push('', '## Arguments', '', '| Argument | Type | Default | Constraints |',
      '| --- | --- | --- | --- |');
    for (const arg of args) {
      if (!arg.name || !arg.type || arg.value === undefined) {
        throw new Error('Incomplete argument metadata: ' + id);
      }
      const constraints = [
        arg.options?.map((option) => {
          const label = arg.optionLabels?.[option];
          return label && label !== option ? label + ' (' + option + ')' : option;
        }).join(', '),
        arg.toggleValues && 'Formats: ' + arg.toggleValues.join(', '),
        arg.toggleValue && 'Default format: ' + arg.toggleValue,
        arg.min !== undefined && 'Minimum: ' + arg.min,
        arg.max !== undefined && 'Maximum: ' + arg.max,
        arg.hint,
      ].filter(Boolean).join('. ');
      lines.push('| ' + [arg.name, arg.type, JSON.stringify(arg.value), constraints].map(field).join(' | ') + ' |');
    }
  }
  await writeFile(new URL(id + '.md', operationsDir), lines.join('\n') + '\n');
}

const groups = Array.from(categories, ([text, items]) => ({ text, items, collapsed: true, collapsible: true }))
  .sort((a, b) => a.text.localeCompare(b.text, 'en'));
const catalogue = ['# Operation reference', '', 'Browse the catalogue by category or search by operation name, ID or alias.'];
for (const { text, items } of groups) {
  catalogue.push('', '<details>', '<summary>' + field(text) + '</summary>', '', ...items.map((item) =>
    '- [' + field(item.text) + '](./' + item.link.split('/').at(-1) + '.md)'), '', '</details>');
}
await writeFile(new URL('index.md', operationsDir), catalogue.join('\n') + '\n');
await writeFile(new URL('operations.json', generated), JSON.stringify(operations));

const typedoc = await Application.bootstrapWithPlugins({
  plugin: ['typedoc-plugin-markdown'],
  entryPoints: [fileURLToPath(new URL('sdk/decodebox.d.mts', dist))],
  tsconfig: fileURLToPath(new URL('../typedoc.tsconfig.json', import.meta.url)),
  name: 'DecodeBox SDK reference',
  readme: 'none',
  outputs: [{ name: 'markdown', path: fileURLToPath(referenceDir) }],
  entryFileName: 'index',
  hideBreadcrumbs: true,
  hidePageHeader: true,
  disableSources: true,
});
const project = await typedoc.convert();
if (!project?.children?.length) throw new Error('TypeDoc did not discover any SDK exports.');
const documented = new Set(project.children.map((declaration) => declaration.name));
const missing = Object.keys(sdk).filter((name) => name !== 'default' && !documented.has(name));
if (missing.length) throw new Error('Undocumented SDK exports: ' + missing.join(', '));
await typedoc.generateOutputs(project);
if (typedoc.logger.hasErrors()) throw new Error('TypeDoc generation failed.');
const reference = [];
for (const directory of await readdir(referenceDir, { withFileTypes: true })) {
  if (!directory.isDirectory()) continue;
  const items = (await readdir(new URL(directory.name + '/', referenceDir)))
    .filter((name) => name.endsWith('.md')).sort().map((file) => {
      const name = file.slice(0, -3);
      return { text: name, link: '/sdk-reference/' + directory.name + '/' + name };
    });
  if (items.length) reference.push({ text: directory.name, items, collapsed: true });
}
await writeFile(new URL('reference.json', generated), JSON.stringify(reference));

const brand = new URL('../../public/', import.meta.url);
await copyFile(new URL('favicon.svg', brand), new URL('favicon.svg', publicDir));
console.log('Documented ' + project.children.length + ' SDK declarations and ' + operations.length + ' operations.');
