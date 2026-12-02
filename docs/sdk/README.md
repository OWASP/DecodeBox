# JavaScript SDK

DecodeBox runs operations, recipes and multilayer analysis in the consuming application.
The hosted browser SDK needs only a script tag.

## Quick start

**Official deployment is pending.** The official `/api.js` and `/api` URLs currently return
HTTP 404. To use the SDK before publication, follow
[Local Development & Offline Usage](#local-development--offline-usage).

Once published, paste this example into an HTML page and open the browser console. It loads
the classic SDK, waits for initialization and decodes `SGVsbG8=` to `Hello`. Hosted usage
requires no clone, Node.js installation, package manager or build.

```html
<meta charset="utf-8">
<script src="https://decodebox.owasp.org/api.js"></script>
<script>
  DecodeBox.ready.then(async () => {
    const result = await DecodeBox.executeOperation("from-base64", "SGVsbG8=");
    console.log(result); // Hello
  });
</script>
```

Input stays in the browser. For module imports, TypeScript and host-specific requirements,
see [runtime integrations](integrations.md). For operations, arguments and recipes, see
the [API reference](api-reference.md).

## Understanding DecodeBox SDK Distribution Paths

`https://decodebox.owasp.org/api` is the extensionless entry point for the classic JavaScript
SDK. Existing integrations use it, including the DecodeBox ZAP add-on’s default **Hosted SDK**
configuration. Once deployed, a GET downloads the script. There is no REST service accepting JSON
requests for server-side encoding or decoding. Call `DecodeBox` in your application.

`https://decodebox.owasp.org/api.js` is the recommended entry point for new browser
integrations. The extension identifies it as JavaScript and helps static hosts choose a
JavaScript MIME type. Both aliases come from one generated classic bundle. The deployment
checks compare their bytes and execute them in Chromium. Their production identity, versions
and MIME types still need verification once the official files are published.

| Feature | `/api` | `/api.js` |
| --- | --- | --- |
| Purpose | Extensionless SDK entry point | Explicit JavaScript entry point |
| Distribution | Classic JavaScript SDK | Classic JavaScript SDK |
| REST API | No | No |
| Browser integration | Supported | Recommended |
| Existing ZAP configuration | Preserved | Alternative where supported |
| New browser integrations | Compatible | Recommended |
| Public SDK API | Same, subject to deployment verification | Same, subject to deployment verification |

### Distribution

The SDK source lives in [src/sdk](../../src/sdk). The build writes the following static files
under `dist/`. After publication their paths are relative to `https://decodebox.owasp.org`.

| Format | Latest build aliases (`main` deployments) | Official milestone archive (`PATCH === 0` tags) |
| --- | --- | --- |
| Classic script, global `DecodeBox` | `/api`, `/api.js`, `/sdk/decodebox.js`, `/sdk/v1/decodebox.js` | `/sdk/v1/{version}/decodebox.js` |
| ES module | `/sdk/decodebox.mjs`, `/sdk/v1/decodebox.esm.js` | `/sdk/v1/{version}/decodebox.mjs` |
| TypeScript module declarations | `/sdk/decodebox.d.mts` | `/sdk/v1/{version}/decodebox.d.mts` |

`v1` is the API major. Latest aliases update on every deployment from `main`, while official
immutable archives under `/sdk/v1/{version}/` (with `SHA256SUMS`) are published from exact
Git tags only for stable milestone releases whose `PATCH` component is zero (for example,
`0.2.0`, `0.3.0`, `0.4.0`). Existing official archives are immutable and never overwritten.

## Local Development & Offline Usage

For offline use or self-hosting, keep a verified copy of the classic bundle alongside your page.
Once official SDK releases are available, you can obtain a versioned bundle directly.
To build from source now, install Node.js 24 and run the following commands.

```sh
git clone https://github.com/OWASP/DecodeBox.git
cd DecodeBox
git switch feat/javascript-sdk # While the SDK is under review in PR #41
npm ci
npm run build
```

For a published SDK release, select its Git tag in place of the review branch. The build creates
`dist/api.js` and the `dist/sdk/` tree shown above. Save this as `dist/example.html` and open
it from disk, or copy both `example.html` and `api.js` to your own static site.

```html
<meta charset="utf-8">
<script src="./api.js"></script>
<script>
  DecodeBox.ready.then(async () => {
    const result = await DecodeBox.executeOperation("from-base64", "SGVsbG8=");
    console.log(result); // Hello
  });
</script>
```

The browser can open these two files and print `Hello` with the network disconnected. To update,
obtain or build the new release, verify its digest, then replace the local bundle and update
any integrity pin your application uses.

### Verify a release

The versioned SDK directory `/sdk/v1/X.Y.Z/` contains `SHA256SUMS` alongside the classic
bundle, ES module and TypeScript declarations. Download all four files for the same version
and run this command in their directory.

```sh
sha256sum -c SHA256SUMS
```

The digest must cover the exact file your integration loads. A manifest downloaded alongside
a bundle detects corruption. For an independent integrity check, compare the digest with one
pinned by your administrator or build the SDK from a trusted release tag and compare manifests.
