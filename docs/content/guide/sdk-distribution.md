# SDK Distribution & Versioning

Choose the classic script for a browser global or Java-enabled GraalJS. Choose the ES module
for JavaScript imports in a browser or Node.js. Take the matching TypeScript declarations if
your application uses TypeScript.

## Latest aliases

These paths are relative to `https://decodebox.owasp.org`. A successful deployment from
`main` updates the latest files, including fixes between project releases.

| Artifact | Latest paths | How to use it |
| --- | --- | --- |
| Classic SDK | `/api`, `/api.js`, `/sdk/decodebox.js`, `/sdk/v1/decodebox.js` | Each serves the same script and exposes `globalThis.DecodeBox`. |
| ESM SDK | `/sdk/decodebox.mjs`, `/sdk/v1/decodebox.esm.js` | Both serve the same module, with default and named exports. |
| TypeScript declarations | `/sdk/decodebox.d.mts` | Save alongside `decodebox.mjs` so TypeScript can resolve its types. |

**`/api` is a JavaScript SDK alias.** A GET downloads the classic bundle. To decode data, load
the bundle and call a method in your application. Sending data to a REST endpoint is not part
of this integration. For a browser script tag, use `/api.js` for its JavaScript MIME type.

## Versioned archives

The `v1` path segment identifies the **SDK API major**. Both `/sdk/v1/decodebox.js` and
`/sdk/v1/decodebox.esm.js` are moving aliases within that major. To select a specific engine
release, use the SDK archive linked in the
[milestone release notes](https://github.com/OWASP/DecodeBox/releases). Its path includes an
additional `X.Y.0` directory.

Release Please selects stable major or minor releases whose patch number is zero. The archive
workflow checks the published release and builds from its exact, clean `vX.Y.0` tag. The tag
must match the project version in `package.json`. Published archives are immutable. Patch
releases can update latest aliases and do not receive their own archive directories.

## Verify an archive

For example, the published `0.3.0` archive contains the classic script, ES module, declarations,
and a `SHA256SUMS` manifest. From an empty directory, download the four files and check all
three digests. This example uses a POSIX shell, curl, and `sha256sum`.

```sh
archive=https://decodebox.owasp.org/sdk/v1/0.3.0
for file in decodebox.js decodebox.mjs decodebox.d.mts SHA256SUMS; do
  curl -fsSLo "$file" "$archive/$file" || exit 1
done
sha256sum -c SHA256SUMS
```

Each artifact should report `OK`. Use the files only after all checks pass. The manifest checks
the bytes against the publisher's list. If your application requires independent verification,
also compare the digest with a pin obtained through a trusted channel. Keep the module and
declarations from the same download together when updating.

## Identify a running build

| Value | Meaning |
| --- | --- |
| `apiVersion` | Full SDK API version. For example, `1.0.0` has major `1`, which corresponds to `v1` in distribution paths. |
| `engineVersion` | Project release version taken from `package.json`. Multiple builds from `main` can share it. |
| `buildId` | In current bundles, up to 12 hex characters from the checked-out Git commit. The builder falls back to `GITHUB_SHA`, then `unknown`. Older bundles, including the 0.3.0 archive, can omit this field. |

```js
await DecodeBox.ready;
console.log(DecodeBox.apiVersion, DecodeBox.engineVersion, DecodeBox.buildId ?? "unavailable");
```

Use these values when reporting a result. For byte verification, use the SHA-256 digest.
See the [changelog](./changelog.md) for project release notes.
