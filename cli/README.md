# DecodeBox CLI

This standalone Node.js package uses the public ESM SDK. Run the following in
`cli/` with Node 22.14+ and npm. No web application build or dependencies are needed.

```sh
npm ci
npm test
npm pack
```

## SDK integrity

The first build fetches [decodebox.mjs](https://decodebox.owasp.org/sdk/decodebox.mjs)
and checks it against the SHA-256 pin in `sdk.mjs`. The npm tarball includes that
file with its embedded license and notices. Subsequent builds reuse the verified
file in `dist/`. Installation and analysis never download an SDK.

The endpoint follows main. If it changes, the build fails closed. For an offline
build, copy the previously verified module into `cli/dist/decodebox.mjs` before
running the commands above. The current pin matches a clean SDK build from
[23a0d2115b5c](https://github.com/OWASP/DecodeBox/commit/23a0d2115b5c).
To rotate it, compare the upstream bytes with a trusted build of the corresponding
revision, review the digest and build ID together, then refresh the local copy
and rerun the tests. Never derive a new pin automatically from the download.
