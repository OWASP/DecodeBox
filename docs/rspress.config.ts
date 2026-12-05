import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@rspress/core';
import { redirectPortal } from './scripts/portal-redirect.ts';

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const base = '/docs/';
const generated = (file: string) => JSON.parse(readFileSync(fromHere('./generated/' + file), 'utf8'));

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
      { text: 'SDK Reference', link: '/sdk-reference/' },
      { text: 'Operations', link: '/operations/' },
      { text: 'Playgrounds', items: [
        { text: 'Operations Explorer', link: '/operations-explorer/' },
        { text: 'Auto Detection Lab', link: '/detection/' },
        { text: 'Encoding & Decoding Lab', link: '/encoding-decoding/' },
      ] },
      { text: 'Open DecodeBox', link: 'https://decodebox.owasp.org/' },
    ],
    sidebar: {
      '/guide/': [
        { text: 'Getting Started', link: '/guide/' },
        { text: 'Quick Start', link: '/guide/quick-start' },
        { text: 'Browser Integration', link: '/guide/browser' },
        { text: 'Node.js Integration', link: '/guide/node' },
        { text: 'GraalJS and ZAP', link: '/guide/graaljs' },
        { text: 'Examples', link: '/guide/examples' },
        { text: 'Changelog', link: '/guide/changelog' },
      ],
      '/sdk-reference/': [
        { text: 'SDK Reference', link: '/sdk-reference/' },
        ...generated('reference.json'),
      ],
      '/operations/': [
        { text: 'Operation Reference', link: '/operations/' },
      ],
    },
    socialLinks: [{ icon: 'github', mode: 'link', content: 'https://github.com/OWASP/DecodeBox' }],
  },
});
