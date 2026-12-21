# DecodeBox CLI

This package provides the SDK loader for the upcoming `decodebox analyse` command.
It has no npm dependencies and does not use the web application's build.
Run the following from `cli/` with Node 22.14+ and npm.

```sh
npm ci --offline
npm test
npm pack
```

## SDK integrity

The [official ESM endpoint](https://decodebox.owasp.org/sdk/decodebox.mjs) follows
`main`. To keep clean builds reproducible, the repository stores a compressed copy
in `vendor/decodebox.mjs.gz`. The current copy matches a clean SDK build from
[23a0d2115b5c](https://github.com/OWASP/DecodeBox/commit/23a0d2115b5cfc43830a9386228027880cbdbaba).

`npm run build` unpacks the snapshot and checks its SHA-256 digest against the pin
in `sdk.mjs`. The npm package ships only the uncompressed SDK with its embedded
licenses and notices. The loader verifies the bytes again before importing them.
Builds, tests and installation work offline.

### Reviewing a new snapshot

1. In a separate checkout of the upstream revision, run `npm ci` and `npm run build:sdk`.
   Compute the SHA-256 of `dist/sdk/decodebox.mjs` from that trusted build.
2. Update the pin and source revision in `sdk.mjs`, the expected build ID in
   `test/sdk.mjs` and the revision link above.
3. From `cli/`, run `npm run snapshot` to fetch the official module. This maintainer
   command replaces the snapshot only after the download matches the reviewed pin.
   If the endpoint has moved, confirm the revision before retrying.
4. Run `npm test` and `npm pack`. Review the snapshot and pin in the same change.
