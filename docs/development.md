# Development

Use Node.js 24 for development and distribution. CI also verifies Node.js 22.12 or later in the
22.x series. Install the locked dependencies at the repository root.

```sh
npm ci
npm run dev
```

Before submitting changes, run the same checks as CI.

```sh
npm run lint
npm run typecheck
npm test -- --run
npm run build
npm run check:sdk-dist
```

The build writes the site to `dist/`, the offline application to `dist/decodebox.html`, the
latest SDK staging bundle and manifest to `build/sdk/`, and the latest SDK aliases under
`dist/` (see [distribution paths](sdk/README.md#distribution)). Use `npm run preview` for the
site, or open the standalone file from disk. `npm run build:sdk` rebuilds the latest SDK alone,
while `npm run build:sdk -- --release vX.Y.Z` builds from a clean checkout of that tag when
`PATCH` is zero. The distribution check executes both module formats and verifies alias bytes
and staging hashes. CI also loads every JavaScript entry point in Chrome and checks SHA-256
with the Java provider. To run the browser check against a local preview, use the URL printed
by Vite.

```sh
node scripts/check-sdk-browser.mjs http://localhost:4173/
```

## Changes and releases

Add operations to the existing registry and supply operation-specific regression vectors.
Keep platform-dependent services in the runtime providers. Changes to public SDK functions
also need contract tests in [src/sdk/sdk.test.ts](../src/sdk/sdk.test.ts) and an API reference
update. Submit changes on a temporary branch targeting `main`.

Release Please manages the project version. The SDK's API major is independent of that version.
The Pages workflow builds from `main`, updates the website and latest SDK aliases (`/api`,
`/api.js`, `/sdk/*`), carries forward existing official milestone archives and the configured
custom domain, and publishes atomically to `gh-pages`. Official versioned archives under
`/sdk/v1/{version}/` are published from exact Git tags only for stable milestone releases
(`PATCH === 0`) and never overwrite existing archives. Production bundles and test output stay
outside the source tree.
