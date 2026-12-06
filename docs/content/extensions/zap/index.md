# ZAP Add-on

The ZAP Add-on runs DecodeBox operations and recipes on selected request or response data
inside ZAP. The DecodeBox project publishes the SDK. The add-on is maintained separately in
the official [ZAP Add-on repository][repo].

## Requirements and compatibility

The add-on requires **ZAP 2.16.0 or later**, ZAP’s **GraalVM JavaScript** add-on
(`graaljs`) **0.9.0 or later**, and the classic DecodeBox SDK with **API major 1**.

ZAP 2.17.0 with GraalVM JavaScript 0.12.0 or 0.14.0 ran the example below with SDK engine
0.3.5. At the declared minimum versions, the same SDK failed with `"Symbol" is not defined`.
Use one of the verified combinations if you see that error.

## Installation

1. In ZAP, open **Manage Add-ons → Installed**. Check the version of **GraalVM JavaScript**.
   If it is missing, install it from **Marketplace**. [ZAP’s add-on manager][manager]
2. Download the latest `.zap` asset from the official [Releases page][releases]. Compare its
   SHA-256 with the digest for that asset.
3. Choose **File → Load Add-on File…**, select the downloaded `.zap`, and confirm installation.
   **Manage Add-ons → Installed** should now list **DecodeBox**. [ZAP’s File menu][file-menu]
4. Open the **DecodeBox** tab. On first use it fetches the hosted SDK. When the status shows
   **Ready**, try the example below. For an internal SDK server, configure the source first.

## Configure the SDK source

Open **Tools → Options → DecodeBox → SDK Source**, or open **Settings** in the DecodeBox tab.
The official `/api` URL downloads the classic JavaScript SDK. ZAP runs that code locally.
There is no REST endpoint for submitting workbench input.

| Source | When to use it |
| --- | --- |
| **Hosted SDK** (default) | Fetches the classic bundle from `https://decodebox.owasp.org/api` over HTTPS. |
| **Self-hosted SDK** | Enter the URL of a classic bundle you serve. The default is `http://127.0.0.1:3000/api`. Remote hosts require HTTPS. |

Choose **Test Connection / Validate SDK**, then **Reload SDK**. Check the active location
and SDK versions in Settings before processing data.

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

The SDK URL supplies executable code. Use a source you trust. For the official origin
(`https://decodebox.owasp.org`, port 443), ZAP relies on TLS certificate and hostname
verification. A configured SHA-256 pin is ignored for that origin.

For a custom source, enter the **SDK bundle’s** digest in **Pinned SHA-256** or verify the
digest through a trusted channel before approving it in ZAP. An explicit pin must match.
A change to a previously approved bundle requires fresh approval.
See [SDK archive verification](../../guide/sdk-distribution.md#verify-an-archive).

For offline use, serve a verified classic bundle on loopback. A fresh installation needs a
reachable SDK source. Plain HTTP is allowed only on loopback.

## Troubleshooting and limitations

| Symptom | What to check |
| --- | --- |
| GraalJS engine unavailable | Check that **GraalVM JavaScript** is installed and enabled in ZAP. After fixing the dependency, reload the SDK. |
| Network or TLS error | Check the SDK URL and server. A remote self-hosted endpoint needs a certificate trusted by ZAP’s JVM. |
| Invalid SDK or unsupported API | Check that the URL serves the classic script with API major 1. |
| Checksum mismatch | Verify the deployed SDK file against its trusted digest before updating the pin. |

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

For other SDK calls you can use in the console, see the
[SDK API Reference](../../sdk-reference/index.md).

[repo]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/
[releases]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/releases
[manager]: https://www.zaproxy.org/docs/desktop/ui/dialogs/manageaddons/
[file-menu]: https://www.zaproxy.org/docs/desktop/ui/tlmenu/file/
