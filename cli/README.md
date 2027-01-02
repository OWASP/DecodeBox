# DecodeBox CLI

Analyse data, detect encodings, identify formats, trace decoding steps or run recipes
locally with the public DecodeBox SDK. Requires Node 22.14+.
The CLI has no npm dependencies, makes no network requests and does not use the web
application's build.

## Usage

Examples use a POSIX shell:

```sh
decodebox analyse sample.b64 --json
decodebox analyse - --json < sample.b64
decodebox analyse sample.b64 --json --timeout 30
decodebox batch ./challenge/ --max-files 3 --json
decodebox batch ./logs/ --recursive --json
decodebox detect sample.b64 --json
decodebox detect - --json < sample.b64
decodebox detect sample.b64 --json --timeout 30
decodebox identify sample.png --json
decodebox identify - --json < sample.png
decodebox auto-decode sample.b64 --json
decodebox auto-decode - --json --max-depth 5 --budget-ms 2000 < sample.b64
decodebox bake sample.b64 --recipe recipe.json --json
decodebox bake - --recipe recipe.json --json --include-output < sample.b64
```

Single-input commands accept a file or `-` for stdin up to and including 4 MiB.
Larger inputs exit with code 2. Batch takes a directory and reports oversize files individually.
Empty input is valid. The command writes one JSON document to stdout and diagnostics
to stderr. Each command versions its JSON schema independently.

### Detection

`detect` ranks possible formats. For a file containing `SGVsbG8=` without a trailing
newline, the bundled SDK produces this report through the CLI:

```json
{
  "schemaVersion": 1,
  "engineVersion": "0.4.0",
  "buildId": "44cd2128bccb",
  "sampling": {
    "limitBytes": 524288,
    "inputExceedsLimit": false
  },
  "candidates": [
    { "id": "from-base64", "confidence": 0.6875 }
  ]
}
```

The CLI preserves the SDK's ordering and numeric confidence scores. Each candidate
contains only its ID and confidence. Format labels can include recovered parameters,
so the CLI omits them along with input, previews, decoded content, evidence and recipe
steps. No matches (including empty input) produce `"candidates": []` and exit 0.

The CLI passes all accepted bytes to the SDK. Its main detection measurements use
up to the first 512 KiB (`sampling.limitBytes`). `sampling.inputExceedsLimit` is true
only when the input is larger than that prefix. This comparison does not tell you
which checks ran or guarantee full coverage. Some checks use smaller samples, others
inspect the original input, and whitespace-only input can return before measurement.
Exceeding the measurement limit still exits 0 on success.

### Identification

`identify` reports possible file signatures, hash formats and structured artefacts
using the complete input bytes. For a PNG signature, the bundled SDK produces this
report through the CLI.

```json
{
  "schemaVersion": 1,
  "engineVersion": "0.4.0",
  "buildId": "44cd2128bccb",
  "matches": [
    { "name": "PNG image", "confidence": 0.97 }
  ]
}
```

The CLI preserves SDK order and confidence values, including ambiguous matches.
For example, `0123456789abcdef0123456789abcdef` is consistent with several hash
formats. Names are SDK display labels. Each match includes only the name and
confidence. The report omits input, previews, decoded content, salts and the SDK's
explanatory fields. Format names can still reveal information about the input.

No matches, including empty input, produce `"matches": []` and exit 0. The pinned SDK
returns up to five matches and skips structured artefact checks for trimmed text
longer than 8,192 JavaScript code units. File signature and hash checks use their
own recognition rules. A match is a format hypothesis.

### Automatic decoding

`auto-decode` follows likely encodings through multiple layers. For
`SGVsbG8sIHdvcmxkIQ==`, the pinned SDK produces this report through the CLI.

```json
{
  "schemaVersion": 1,
  "engineVersion": "0.4.0",
  "buildId": "44cd2128bccb",
  "layers": [
    { "id": "from-base64", "confidence": 0.6875 }
  ],
  "termination": { "reason": "plain", "complete": true }
}
```

Each layer lists the SDK operation ID and confidence in decoding order. The report
omits raw and decoded values, format labels, previews, evidence, operation arguments,
alternate paths and embedded matches. If there are no decoding steps, `layers` is empty.
The SDK supplies `termination.complete` and the reason `plain`, `identified`,
`remainder`, `tooShort`, `depth`, `budget`, `cycle`, or `failed`.

`--max-depth` accepts integers from 0 to 64 (default 64). The SDK treats 0 as one
step. `--budget-ms` accepts integers from 0 to 60000 (default 10000). The SDK checks
its budget between decoding steps. All SDK termination reasons produce a report
and exit 0. The worker's separate `--timeout` can interrupt an in-progress step
and exits 3 without a report.

### Recipe execution

`bake` runs a recipe from a local UTF-8 JSON file of up to 4 MiB. Stdin supplies the
input bytes. The recipe uses the pinned SDK's format, an array of up to 128
steps or an object containing one `steps` array. For example, save this as
`recipe.json`.

```json
[
  { "opId": "from-base64" },
  { "opId": "reverse" }
]
```

Each step uses an exact SDK operation ID and may include `args` and a boolean
`disabled` flag. The SDK validates operation IDs and arguments. An empty steps
array leaves the input unchanged. Use SDK `opId` keys in the recipe. The web
editor's `op` syntax and recipe library exports have separate formats.

For input `SGVsbG8=`, the default report is:

```json
{
  "schemaVersion": 1,
  "engineVersion": "0.4.0",
  "buildId": "44cd2128bccb",
  "completedOperations": ["from-base64", "reverse"],
  "outputType": "text",
  "byteLength": 5
}
```

The report preserves the SDK's unique operation IDs in order of last successful
execution. It omits input, recipe arguments, timings and output by default.
`--include-output` adds the final SDK string (here `"olleH"`). Treat that field
as sensitive if the input or recipe contains private data. It is the SDK string
representation even for byte and image outputs. `outputType` is the SDK's
classification, and `byteLength` is the SDK's size for the result.

The CLI checks recipe file size, UTF-8, JSON and the top-level steps array
before reading input. These errors and SDK recipe validation failures exit 2.
If recipe execution fails, the CLI exits 3 and reports only the zero-based
failing step index when available. Both errors leave stdout empty.

### Analysis

`analyse` reports security findings and indicator counts. Example for a file containing
`https://example.org`:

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

### Batch analysis

`batch` runs the same analysis as `analyse` on each regular file. It skips symlinks,
special files and the file receiving directly redirected stdout, if any.
Subdirectories are included only with `--recursive`. Paths are
relative to the requested directory, use `/` separators and are sorted by UTF-16
code unit before applying `--max-files` (default 100, range 1 to 1000).
Filenames are visible in the report. Raw and decoded content and individual
indicator values are omitted.

Save the report outside the scanned directory. PowerShell can create the output
file before the scan starts and pipe stdout to it, so a report inside the
directory can count toward `--max-files`.

```powershell
decodebox batch ./samples --max-files 1 --json > ./report.json
```

For example, `decodebox batch ./challenge/ --max-files 3 --json` with two readable
files, an unreadable file and two later files named `z-extra-a.txt` and
`z-extra-b.txt` returns exit 4 and a report like this:

```json
{
  "schemaVersion": 1,
  "engineVersion": "0.4.0",
  "buildId": "44cd2128bccb",
  "truncated": true,
  "limits": { "maxFiles": 3 },
  "limitReached": "maxFiles",
  "summary": { "attempted": 3, "successful": 2, "failed": 1 },
  "files": [
    {
      "path": "challenge.b64", "status": "success", "truncated": false,
      "findings": [], "indicatorCounts": { "url": 1, "domain": 1 }
    },
    {
      "path": "data.hex", "status": "success", "truncated": false,
      "findings": [], "indicatorCounts": {}
    },
    { "path": "private.txt", "status": "error", "error": { "code": "UNREADABLE_FILE" } }
  ]
}
```

- Each unreadable or oversized file consumes one attempt. Its error code is
  `UNREADABLE_FILE` or `INPUT_TOO_LARGE`. Processing continues even after a failure.
  If every attempted file fails, the report still lists the errors and exits 4.
  An empty directory produces zero counts and exits 0.
- Batch `truncated` is true only when the file cap skips eligible files. With
  exactly three files in this example it would be false and `limitReached` would
  be null. A successful row retains the SDK’s own `truncated` flag. Either kind
  of truncation or any failed row gives exit 4.
- Discovery scans at most 10,000 directory entries in total, including skipped
  entries. If there are more, or a directory cannot be scanned, the sorted list
  cannot be established. The command exits 2 without a report. A symlink as the
  input directory is rejected.
- Files are processed one at a time with the same byte limit as `analyse`.
  One timeout covers discovery, reads and analysis. SDK or runtime failure
  aborts the batch with exit 3 and no JSON report.

### Exit codes and diagnostics

| Exit | Meaning |
| --- | --- |
| 0 | Successful report, including detection or identification with no matches |
| 2 | Invalid arguments, unreadable input or input over the size limit |
| 3 | SDK verification, execution, timeout or output failure |
| 4 | Incomplete `analyse` or `batch` report. Read the JSON on stdout |

`--timeout` accepts 1 to 99999 whole seconds (default 60). For single-input commands,
the timer starts after the CLI reads the input. All commands run in a worker so
the CLI can stop even a synchronous SDK call. A timeout leaves stdout empty.

By default, diagnostics omit arguments, input and decoded data. Set
`DECODEBOX_DEBUG=1` for SDK and execution stack traces, which may contain sensitive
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
4. The public SDK does not expose its detection measurement limit. The CLI tests
   place an invalid Base64 byte just inside and outside the reported prefix to
   catch changes. If the boundary moves, verify the tagged SDK's `MAX_DETECT_BYTES`
   in `src/engine/detection/detect.ts` and update `detectionLimitKiB` in
   `decodebox.mjs`, the tests and this README. Check that candidate IDs still
   omit input fragments and recovered arguments.
5. Check that identification names still come from the SDK's format catalogue
   and omit input fragments and recovered values.
6. Run `npm test` and `npm pack`. Review the snapshot and pin in the same change.

The weekly `npm run check:upstream` job emits a GitHub Actions warning with the
pinned and observed SHA-256 digests if the archive changes. Fetch errors and
other unexpected failures still fail the job. Monitoring never updates the pin
or snapshot. Refresh, build, provenance checks and loading require an exact match.
