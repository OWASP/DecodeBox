# ZAP Add-on

The DecodeBox workbench adds a tab to the ZAP desktop where you can decode a selected value,
inspect its format, or run a recipe. The main DecodeBox project publishes the SDK and its
operations. The independently maintained add-on provides the workbench, transfers data from
ZAP editors, and loads the SDK into ZAP’s GraalJS runtime. This guide covers
[add-on v0.1.2 (alpha)][release]. For source code and add-on issues, visit the official
[ZAP Add-on repository][repo].

## Requirements and compatibility

| Component | Requirement for add-on v0.1.2 |
| --- | --- |
| ZAP desktop | The package declares ZAP **2.16.0 or later**. [Upstream CI][ci] builds and tests against 2.16.0 and 2.17.0 on Java 17. |
| GraalVM JavaScript | The package requires ZAP add-on **`graaljs` 0.9.0 or later**. This version refers to the ZAP add-on that provides the `Graal.js` engine. Choose a version compatible with your ZAP installation. |
| DecodeBox SDK | Use a classic JavaScript bundle exposing `globalThis.DecodeBox` with API major **1**. On load, the add-on waits for SDK readiness and checks the required methods, engine metadata, and operation catalogue. |

On **ZAP 2.17.0**, GraalVM JavaScript add-on versions **0.12.0** and **0.14.0** each loaded SDK
API 1.0.0, engine 0.3.5, and decoded the example below. At the declared minimum (ZAP 2.16.0
and GraalVM JavaScript 0.9.0), the same SDK failed during initialization with
`"Symbol" is not defined`. Use one of the verified combinations if you encounter that error.

The add-on version and SDK engine version can change independently. For embedding the SDK in
your own JVM application, see [GraalJS Integration](../../guide/graaljs.md).

## Installation

1. In ZAP, open **Manage Add-ons → Installed**. Check the version of **GraalVM JavaScript**.
   If it is missing, install it from **Marketplace**. [ZAP’s add-on manager][manager]
2. Download the latest `.zap` asset from the official [Releases page][releases]. To verify the
   download, compare the file’s SHA-256 with the digest shown for that release asset.
3. Choose **File → Load Add-on File…**, select the downloaded `.zap`, and confirm installation.
   **Manage Add-ons → Installed** should now list **DecodeBox**. [ZAP’s File menu][file-menu]
4. Open the **DecodeBox** tab. On first use it fetches the hosted SDK. When the status shows
   **Ready**, try the example below. For an internal SDK server, configure the source first.

## Configure the SDK source

Open **Tools → Options → DecodeBox → SDK Source**, or open **Settings** in the DecodeBox tab.
The add-on fetches JavaScript from the selected URL. The workbench passes input to that code
inside ZAP. The official `/api` path serves a classic script and accepts no decoding requests.

| Source | When to use it |
| --- | --- |
| **Hosted SDK** (default) | Loads `https://decodebox.owasp.org/api`. This is a moving SDK alias. Hosted mode requires HTTPS. |
| **Self-hosted SDK** | Point **SDK URL** to a classic bundle on a server you control. The default is `http://127.0.0.1:3000/api`. You supply the server. Use HTTPS for a remote host. Plain HTTP is allowed only on loopback. |

For a reproducible installation, serve a verified classic release bundle and enter its digest
in **Pinned SHA-256**. Use the SDK file’s 64 hexadecimal digits here. The `.zap` download has
its own, different digest.
See [SDK archive verification](../../guide/sdk-distribution.md#verify-an-archive).

Choose **Test Connection / Validate SDK** to fetch and initialize the candidate. Choose
**Reload SDK** to apply it. In **Active SDK & Connectivity Information**, check the active
location, API and engine versions, and operation count before processing data.

## Use the workbench

1. In **Input**, select **UTF-8** and paste `SGVsbG8gWkFQ`.
2. Open **Operations**, search for **From Base64** (`Ctrl+K` focuses search), and select it.
   With **Auto Bake** enabled, **Output** shows `Hello ZAP`. With Auto Bake off, press
   `Ctrl+Enter` to run the operation after an edit.
3. To inspect a captured value, select text in a ZAP request or response editor, right-click,
   and choose **Send to DecodeBox**. From History or Sites, choose the request, response, or
   body you want to copy. The workbench opens with that input.

For unknown input, read **Detection Results** to inspect candidate layers and their evidence.
**Suggestions** offers next operations when the loaded SDK supplies hints. To repeat a
transformation, add operations to **Recipes**, arrange the steps, then choose **Run Recipe**.
**Save / Load Recipes** stores steps and arguments in the ZAP profile. Recipe libraries can be
imported or exported in DecodeBox v1 JSON format. Check arguments for sensitive values before
sharing an export.

## Security and offline use

The SDK URL supplies executable code. With the published SDK, decoding and analysis run locally.
For the exact official HTTPS origin (`decodebox.owasp.org`, port 443), v0.1.2 relies on JVM
certificate and hostname verification. It records the bundle’s SHA-256 but skips pin enforcement
on that origin, even when the pin field is filled. Redirects away from the origin are rejected.

For a custom origin, an explicit pin must match. Without a pin, the add-on requires interactive
approval of the downloaded digest and remembers it for that URL. A change requires a fresh
approval. Verify the digest through a trusted channel before approving the code.
[v0.1.2 download and trust policy][fetcher]

The release has two URL-based sources. Its cache can reuse a verified download when the server
responds `304 Not Modified`. A fresh installation needs a reachable SDK server, which can run
on loopback in a disconnected environment. A bundled SDK for offline first use is proposed in
[add-on PR #6][offline-proposal].

## Troubleshooting and limitations

| Symptom | What to check |
| --- | --- |
| GraalJS engine unavailable | Check that **GraalVM JavaScript** is installed and enabled in ZAP. After fixing the dependency, reload the SDK. |
| Network or TLS error | Check the active SDK URL, the server, and its certificate chain. A remote self-hosted URL requires a certificate trusted by ZAP’s JVM. |
| Invalid SDK, missing methods, or unsupported API | Serve the classic script directly. An HTML page, ES module, or incompatible major cannot initialize the workbench. The download limit is 10 MiB. |
| Checksum mismatch or approval required | Compare the expected digest with the deployed SDK file. Update the pin only after verifying the change, or use Settings to review a custom URL’s approval. A failed reload preserves the previously active SDK if one was loaded. |
| Detection or Suggestions is sparse | On compatible SDKs lacking `inspect`, inspection falls back to `autoDecode` and uses `analyse` when available. Identification needs `identify`, and the Suggestions view returns no hints without `hints`. |

The release contains code for Ed25519 signed-manifest verification, but the settings and
startup paths supply no manifest or public key. For custom sources, use the pin or approval
controls described above. [v0.1.2 SDK load requests][requests]

## Script Console

To run a standalone script separately from the native workbench, set `DECODEBOX_SDK` to the
absolute path of a verified classic SDK file before starting ZAP. In the Script Console,
create a **Stand Alone** script using the **Graal.js** engine. Run the following to print
`Hello ZAP`. This script uses the file you select and manages its own trust.

```js
const path = Java.type("java.lang.System").getenv("DECODEBOX_SDK");
if (!path) throw new Error("Set DECODEBOX_SDK to a verified local file");
load(String(path));
DecodeBox.ready.then(async () => {
  const output = await DecodeBox.executeOperation("from-base64", "SGVsbG8gWkFQ");
  if (output !== "Hello ZAP") throw new Error("Unexpected decoded text");
  print(output);
});
```

For add-on updates and workbench issues, use the [add-on repository][repo] and its
[releases][releases]. The [SDK API Reference](../../sdk-reference/index.md) covers the operations
and data types supplied by the main project.

[repo]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/
[release]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/releases/tag/v0.1.2
[releases]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/releases
[ci]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/actions/runs/46362258357
[manager]: https://www.zaproxy.org/docs/desktop/ui/dialogs/manageaddons/
[file-menu]: https://www.zaproxy.org/docs/desktop/ui/tlmenu/file/
[fetcher]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/blob/v0.1.2/src/main/java/org/owasp/decodebox/zap/sdk/RemoteSdkFetcher.java
[requests]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/blob/v0.1.2/src/main/java/org/owasp/decodebox/zap/sdk/SdkSource.java
[offline-proposal]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/pull/6
