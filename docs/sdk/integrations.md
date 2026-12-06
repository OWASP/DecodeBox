# Runtime integrations

## Browser and TypeScript

See [browser integration](../content/guide/browser.md) and
[TypeScript setup](../content/guide/node.md#typescript).

## GraalJS

See [GraalJS integration and Java host requirements](../content/guide/graaljs.md#graaljs).

## ZAP

The native add-on defaults to the extensionless `/api` in Hosted SDK mode. See the
[distribution guide](../content/guide/sdk-distribution.md#latest-aliases) for classic SDK aliases.

To run a local SDK in the Script Console, select **Stand Alone** and **ECMAScript : Graal.js**.
Set `DECODEBOX_SDK` to the absolute path of a verified classic bundle before starting ZAP.
Run this script and check its output in the console.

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

The separate [native ZAP add-on](https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon)
has its own trust policy. It checks SDK size, API major and SHA-256. A changed bundle needs
a separately trusted digest or the add-on's supported approval process. A plain checksum list
does not satisfy its signed-manifest mode. Host permissions and trusted pins are managed by the
consumer. See [release verification](../content/guide/sdk-distribution.md#verify-an-archive).
