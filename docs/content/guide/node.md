# Node.js integration

Use Node.js 22.12.0 or later within 22.x, or Node.js 24.0.0 and later. The repository declares
`^22.12.0 || >=24.0.0` and runs CI on Node 22 and 24.

## Run an ES module

Download `decodebox.mjs` into an `sdk/` subdirectory of your application. For a pinned release,
use the [archive download and verification instructions](./sdk-distribution.md#verify-an-archive).
Save the following as `decode.mjs` beside the `sdk/` directory. The `.mjs` extension selects ES
modules even in a project whose other files use CommonJS.

```js
import DecodeBox, { DecodeBoxError } from "./sdk/decodebox.mjs";

try {
  await DecodeBox.ready;
  const input = process.argv[2] ?? "SGVsbG8=";
  const output = await DecodeBox.executeOperation("from-base64", input, {
    "Remove non-alphabet chars": false,
  });
  console.log(output);
} catch (error) {
  if (!(error instanceof DecodeBoxError)) throw error;
  console.error(error.code, error.message);
  process.exitCode = 1;
}
```

Run `node decode.mjs SGVsbG8=` to print `Hello`. Run `node decode.mjs "%!"` to exercise the
failure path. The default import provides the SDK object. Named imports such as `ready`,
`executeOperation`, and `DecodeBoxError` are also available.

## Error handling

An unknown operation rejects with `UNKNOWN_OPERATION`. Invalid arguments can reject with
`INVALID_INPUT`, and inputs above the SDK size limit reject with `LIMIT_EXCEEDED`. In the
example, invalid Base64 reaches the operation and rejects with `OPERATION_FAILED`.

For a recipe, handle both validation errors and the optional `error` field on a resolved
[`bake` result](./examples.md#run-a-recipe).

## TypeScript

Keep `sdk/decodebox.d.mts` beside the matching `sdk/decodebox.mjs`. Import the JavaScript
filename in your code. With TypeScript's `module` and `moduleResolution` set to `NodeNext`,
a `.mts` source file resolves the runtime module and its declarations together.

```ts
import DecodeBox, { type Step } from "./sdk/decodebox.mjs";

await DecodeBox.ready;
const steps: Step[] = [{ opId: "from-base64" }];
const result = await DecodeBox.bake("SGVsbG8=", steps);
if (result.error) throw new Error(result.error.message);
console.log(result.output); // Hello
```

## Versioned files and checksums

See [SDK Distribution & Versioning](./sdk-distribution.md#verify-an-archive) to choose a
milestone and verify the module and its declarations before adding them to your application.
