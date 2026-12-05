# DecodeBox Developer Portal

The portal uses Rspress and is published under
[decodebox.owasp.org/docs/](https://decodebox.owasp.org/docs/).

## Local development

Use Node.js 24. From the repository root, install the application dependencies,
then start the documentation development server:

```bash
npm ci
cd docs
npm ci
npm run dev
```

Open the URL printed by Rspress at the `/docs/` path. Restart the server after
changing the SDK to regenerate the references and refresh the local SDK bundle.

## Production build

From the repository root:

```bash
npm run build
npm --prefix docs run build:site
npm run preview
```

The root build creates the application, standalone edition and official SDK.
The portal build generates SDK and operation Markdown from that SDK and places
the website under `dist/docs/`. Open `/docs/` on the Vite preview server to
preview the complete artifact with the SDK served from the same origin.

Edit the authored pages in `content/`. The build recreates the reference pages
and navigation, so changes to those belong in the SDK or generator.

## Browser verification

With the complete build served on port 4173 and Google Chrome installed, run
this smoke check from the repository root:

```bash
node docs/scripts/check-browser.mjs http://127.0.0.1:4173
```

Pass the documentation dev server's URL and add `--local-dev` to test the
locally built SDK. The check covers navigation, search, SDK execution, and
clipboard actions.

## Dependency audit

CI audits this package independently and blocks high and critical findings.
Two moderate advisories ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)
and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4))
affect `minimatch` and are also reported against TypeDoc and its Markdown plugin.
TypeDoc only matches trusted repository paths during reference generation.
Patched minimatch 11 releases lack `matchOne`, which TypeDoc 0.28.20 uses to
discover declarations. Recheck compatibility when updating TypeDoc.
