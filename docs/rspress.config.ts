import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@rspress/core';
import { redirectPortal } from './scripts/portal-redirect.ts';

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const base = '/docs/';
const generated = (file: string) => JSON.parse(readFileSync(fromHere('./generated/' + file), 'utf8'));

const reference = [
  { text: 'SDK API Reference', link: '/sdk-reference/' },
  { text: 'Operation Catalogue', link: '/operations/' },
];
const playgrounds = [
  { text: 'Overview', link: '/playgrounds/' },
  { text: 'Operations Explorer', link: '/operations-explorer/' },
  { text: 'Format Detection Lab', link: '/detection/' },
  { text: 'Encoding & Decoding Lab', link: '/encoding-decoding/' },
];
const playgroundSidebar = [{ text: 'Playgrounds', items: playgrounds }];

export default defineConfig({
  root: fromHere('./content'),
  outDir: fromHere(process.env.NODE_ENV === 'development' ? './.rspress-dev' : '../dist/docs'),
  base,
  // Keep the directory URL after hydration while emitting .html operation pages.
  route: { cleanUrls: false, cleanUrlsRedirect: false },
  siteOrigin: 'https://decodebox.owasp.org',
  title: 'DecodeBox Developer Portal',
  description: 'Guides and SDK reference for OWASP DecodeBox.',
  logo: { light: '/favicon.svg', dark: '/favicon.svg', width: 28, height: 28 },
  logoText: 'DecodeBox',
  icon: '/favicon.svg',
  globalStyles: fromHere('./theme/style.css'),
  llms: false,
  search: { searchHooks: fromHere('./theme/search.ts') },
  builderConfig: {
    output: { cleanDistPath: true },
    server: {
      setup({ action, server }) {
        server.middlewares.use(redirectPortal);
        if (action !== 'dev') return;
        const sdk = readFileSync(fromHere('../dist/api.js'));
        server.middlewares.use((request, response, next) => {
          if (request.url?.split('?')[0] !== base + 'sdk-local.js') {
            next();
            return;
          }
          response.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          response.end(sdk);
        });
      },
    },
  },
  themeConfig: {
    nav: [
      { text: 'Guides', link: '/guide/' },
      { text: 'Reference', link: '/sdk-reference/', activeMatch: '/(sdk-reference|operations)/' },
      {
        text: 'Playgrounds',
        link: '/playgrounds/',
        activeMatch: '/(playgrounds|operations-explorer|detection|encoding-decoding)/',
      },
      { text: 'Extensions', link: '/extensions/' },
    ],
    sidebar: {
      '/guide/': [
        { text: 'Getting Started', link: '/guide/' },
        { text: 'Quick Start', link: '/guide/quick-start' },
        { text: 'SDK integration', items: [
          { text: 'Browser Integration', link: '/guide/browser' },
          { text: 'Node.js Integration', link: '/guide/node' },
          { text: 'GraalJS Integration', link: '/guide/graaljs' },
          { text: 'SDK Distribution & Versioning', link: '/guide/sdk-distribution' },
        ] },
        { text: 'Examples', link: '/guide/examples' },
        { text: 'Development', link: '/guide/development' },
      ],
      '/sdk-reference/': [
        { text: 'Reference', items: reference },
        ...generated('reference.json'),
      ],
      '/operations/': [
        { text: 'Reference', items: reference },
      ],
      '/playgrounds/': playgroundSidebar,
      '/operations-explorer/': playgroundSidebar,
      '/detection/': playgroundSidebar,
      '/encoding-decoding/': playgroundSidebar,
      '/extensions/': [
        { text: 'Extensions', items: [
          { text: 'Overview', link: '/extensions/' },
          { text: 'ZAP Add-on', link: '/extensions/zap/' },
        ] },
      ],
    },
    socialLinks: [{ icon: 'github', mode: 'link', content: 'https://github.com/OWASP/DecodeBox' }],
  },
});
