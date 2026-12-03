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

Once CI and CodeQL pass for a `main` commit, Pages builds the website and latest SDK, publishes
them atomically to `gh-pages`, and verifies the served aliases and application scripts against the
build. It carries existing archive trees forward by Git object ID. Historical checksums and
archive jobs play no part in this deployment.

Release Please proposes a minor version for `feat:` and a patch for `fix:`. Its release PR
updates the package version and changelog. For stable releases with patch zero, the changelog
also lists the SDK downloads. Merging the release PR creates the release and tag. A separate
job then builds that milestone's SDK from the verified tag, publishes it at `/sdk/v1/{version}/`,
and verifies the served bytes. A retry of the failed archive job accepts identical bytes and
rejects changes to an existing archive.

To recover an archive after an interrupted release, run **Release Please** from `main` with
only `archive_tag` set (for example, `v0.4.0`). Recovery requires a published Release Please
milestone whose tag contains an SDK build, a verified standalone asset, and successful push CI
and CodeQL for the tagged commit. It uses the same immutable publisher as automatic releases.

To retire the three legacy patch archives, manually run **Retire obsolete SDK archives** from
`main`. Its fixed scope is `0.3.1`, `0.3.2`, and `0.3.3`. Repeating it preserves the same tree.
