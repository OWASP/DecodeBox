# DecodeBox CLI

Analyse one file or stdin locally with the public DecodeBox SDK. Requires Node 22.14+.
The CLI has no npm dependencies, makes no network requests and does not use the web
application's build.

## Usage

Examples use a POSIX shell:

```sh
decodebox analyse sample.b64 --json
decodebox analyse - --json < sample.b64
decodebox analyse sample.b64 --json --timeout 30
```

Use `-` for stdin. The CLI accepts files and stdin up to and including 4 MiB.
Larger inputs exit with code 2.
Empty input is valid. The command writes one JSON document to stdout and diagnostics
to stderr. Example for a file containing `https://example.org`:

```json
{
  "schemaVersion": 1,
  "engineVersion": "0.4.0",
  "buildId": "44cd2128bccb",
  "truncated": false,
  "findings": [],
  "indicatorCounts": { "url": 1, "domain": 1 }
}
```

Each finding includes `id`, `severity`, `title`, `depth` and the decoding `path`.
The report omits raw input, decoded content, evidence and individual indicator values.
Counts group indicators by kind, even when there are no findings.

The SDK scans the first 128 KiB of each layer for findings. This is separate from
the 4 MiB input limit. The pinned SDK 0.4.0 can miss findings past that point
while reporting `truncated: false`. Newer SDK builds on `main` flag a layer
that exceeds this scan limit. When `truncated` is true, the CLI still writes
valid JSON to stdout and exits with code 4.

| Exit | Meaning |
| --- | --- |
| 0 | Complete report, including any findings |
| 2 | Invalid arguments, unreadable input or input over the size limit |
| 3 | SDK verification, analysis, timeout or output failure |
| 4 | The SDK truncated analysis. Read the partial JSON report on stdout |

`--timeout` accepts 1 to 99999 whole seconds (default 60). The timer starts after
the CLI reads the input. Analysis runs in a worker so the CLI can stop even a
synchronous SDK call. A timeout leaves stdout empty.

By default, diagnostics omit arguments, input and decoded data. Set
`DECODEBOX_DEBUG=1` for SDK and analysis stack traces, which may contain sensitive
details.

When piping from another command, use `set -o pipefail`. If the producer fails,
the CLI cannot tell its partial output from complete input.

`decodebox --help` prints usage and `decodebox --version` prints the CLI and SDK versions.

## Build and test

Run from `cli/` in a checkout. No web application build or dependencies are needed.

```sh
npm ci --offline
npm test
npm pack
```

For local development, run `node decodebox.mjs analyse sample.b64 --json` after
`npm run build`. To try the packaged command, install the tarball into a fresh
directory with `npm install --offline --prefix . /path/to/decodebox-cli-0.1.0.tgz`
and run `node_modules/.bin/decodebox` (on Windows, `node_modules\.bin\decodebox.cmd`).

The package is private until the maintainers are ready to publish. `npm pack`
still creates a tarball for local installation and testing.

## SDK integrity

The CLI pins the immutable SDK archive of an `X.Y.0` release. The [manifest](sdk.json)
records its URL, engine version, tag commit and the SHA-256 of the uncompressed SDK.
A compressed copy in `vendor/decodebox.mjs.gz` keeps builds offline and reproducible.

`npm run build` verifies the extracted bytes. The npm package ships the
uncompressed SDK with its embedded notices, along with the CLI's LICENSE and NOTICE.
The loader verifies the bytes again before importing them. Builds, installation
and both test commands (`npm test` and `node --test`) work offline.

### Automated updates

After Release Please publishes and verifies a milestone archive, **Propose a CLI SDK update**
rebuilds the tagged commit, verifies the downloaded SDK against that build and runs the CLI
tests. A separate job proposes only the manifest and snapshot for human review. For a retry,
run that workflow from `main` with the published tag (`vX.Y.0`). Flag critical patch releases
for maintainer review since patches have no archive.

On the first generated PR, check that required CI starts. Select **Approve workflows to run**
if prompted. If checks are still missing, close and reopen the PR.

### Reviewing a new snapshot

1. In a separate checkout of the release tag, run `npm ci` and `npm run build:sdk`.
   Compute the SHA-256 of `dist/sdk/decodebox.mjs` from that trusted build.
2. Update `sdk.json` with the reviewed digest, archive URL, full tag commit and engine
   version. CI rebuilds the tag independently and compares its digest with the pin.
3. From `cli/`, run `npm run snapshot` to fetch the archive, or
   `npm run snapshot -- --from /path/to/dist/sdk/decodebox.mjs` to use the trusted build.
   Both paths enforce an 8 MiB limit and verify the bytes before replacing the snapshot.
4. Run `npm test` and `npm pack`. Review the snapshot and pin in the same change.

The weekly `npm run check:upstream` job emits a GitHub Actions warning with the
pinned and observed SHA-256 digests if the archive changes. Fetch errors and
other unexpected failures still fail the job. Monitoring never updates the pin
or snapshot. Refresh, build, provenance checks and loading require an exact match.
