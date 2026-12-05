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

## Dependency audit

CI audits this package independently. The three moderate advisories reported on
install all trace to typedoc's `minimatch` dependency; typedoc applies it only to
trusted repository paths while generating the reference, and no typedoc release
avoids the advisory yet, so they are reported but do not block.
