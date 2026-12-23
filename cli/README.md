# DecodeBox CLI

This package provides the SDK loader for the upcoming `decodebox analyse` command.
It has no npm dependencies and does not use the web application's build.
Run the following from `cli/` with Node 22.14+ and npm.

```sh
npm ci --offline
npm test
npm pack
```

The package is private until the maintainers are ready to publish. `npm pack`
still creates a tarball for local installation and testing.

## SDK integrity

The [official ESM endpoint](https://decodebox.owasp.org/sdk/decodebox.mjs) follows
`main`. To keep clean builds reproducible, the repository stores a compressed copy
in `vendor/decodebox.mjs.gz`. The [manifest](sdk.json) records the source commit,
engine version, URL and SHA-256 of the uncompressed SDK.

`npm run build` verifies the extracted bytes. The npm package ships the
uncompressed SDK with its embedded notices, along with the CLI's LICENSE and NOTICE.
The loader verifies the bytes again before importing them. Builds, installation
and both test commands (`npm test` and `node --test`) work offline.

### Reviewing a new snapshot

1. In a separate checkout of the upstream revision, run `npm ci` and `npm run build:sdk`.
   Compute the SHA-256 of `dist/sdk/decodebox.mjs` from that trusted build.
2. Update `sdk.json` with the reviewed digest, full commit on main and engine version.
   CI rebuilds that commit independently and compares its digest with the pin.
3. From `cli/`, run `npm run snapshot -- --from /path/to/dist/sdk/decodebox.mjs`
   to use the trusted build, or `npm run snapshot` to fetch the official module.
   Both paths enforce an 8 MiB limit and verify the bytes before replacing the snapshot.
4. Run `npm test` and `npm pack`. Review the snapshot and pin in the same change.

The weekly `npm run check:upstream` job emits a GitHub Actions warning with the
pinned and observed SHA-256 digests when the endpoint changes. Fetch errors and
other unexpected failures still fail the job. Monitoring never updates the pin
or snapshot. Refresh, build, provenance checks and loading require an exact match.
