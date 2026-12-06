import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Application } from 'typedoc';
import { argumentCells } from './operation-arguments.mjs';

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

// Encode literal metadata before MDX interprets Markdown, HTML or table delimiters.
const field = (value) => String(value).replace(
  /[&<>{}|`\\*_~[\]#\r\n-]/g, (char) => {
    const entity = `&#${char.charCodeAt(0)};`;
    // MDX trims spaces adjacent to a newline inside a single text node.
    return char === '\n' || char === '\r' ? `<span>${entity}</span>` : entity;
  },
);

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
      lines.push('| ' + argumentCells(arg).map(field).join(' | ') + ' |');
    }
  }
  await writeFile(new URL(id + '.md', operationsDir), lines.join('\n') + '\n');
}

const groups = Array.from(categories, ([text, items]) => ({ text, items, collapsed: true, collapsible: true }))
  .sort((a, b) => a.text.localeCompare(b.text, 'en'));
const catalogue = ['# Operation Catalogue {#operation-reference}', '', 'Browse the catalogue by category or search by operation name, ID or alias.'];
for (const { text, items } of groups) {
  catalogue.push('', '<details>', '<summary>' + field(text) + '</summary>', '', ...items.map((item) =>
    '- [' + field(item.text) + '](./' + item.link.split('/').at(-1) + '.md)'), '', '</details>');
}
await writeFile(new URL('index.md', operationsDir), catalogue.join('\n') + '\n');
await writeFile(new URL('operations.json', generated), JSON.stringify(operations));

const typedoc = await Application.bootstrapWithPlugins({
  plugin: ['typedoc-plugin-markdown'],
  entryPoints: [fileURLToPath(new URL('sdk/decodebox.d.mts', dist)).replaceAll('\\', '/')],
  tsconfig: fileURLToPath(new URL('../typedoc.tsconfig.json', import.meta.url)),
  name: 'DecodeBox SDK reference',
  readme: fileURLToPath(new URL('../sdk/api-reference.md', import.meta.url)),
  mergeReadme: true,
  indexFormat: 'table',
  groupOrder: [
    'Functions', 'Variables', 'Type Aliases', 'Interfaces', 'Classes',
    'Constructors', 'Properties', 'Methods', '*',
  ],
  categorizeByGroup: true,
  categoryOrder: ['Operations and recipes', 'Detection and analysis', 'Runtime and catalogue'],
  sort: ['kind', 'external-last', 'instance-first', 'alphabetical'],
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

function sidebarItem({ title, path, children }) {
  return {
    text: title,
    ...(path && { link: '/sdk-reference/' + path.replace(/\.md$/, '') }),
    ...(children?.length && {
      items: children.map(sidebarItem),
      collapsed: children.every(child => !child.children?.length),
    }),
  };
}
typedoc.renderer.postMarkdownRenderAsyncJobs.push(async ({ navigation }) => {
  await writeFile(new URL('reference.json', generated), JSON.stringify(navigation.map(sidebarItem)));
});
await typedoc.generateOutputs(project);
if (typedoc.logger.hasErrors()) throw new Error('TypeDoc generation failed.');

const brand = new URL('../../public/', import.meta.url);
await copyFile(new URL('favicon.svg', brand), new URL('favicon.svg', publicDir));
console.log('Documented ' + project.children.length + ' SDK declarations and ' + operations.length + ' operations.');
