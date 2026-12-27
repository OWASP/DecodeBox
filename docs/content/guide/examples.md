# Examples

Load the [browser SDK](./browser.md) or import the [ES module in Node.js](./node.md) as
`DecodeBox`, then run `await DecodeBox.ready`. Each example below can run independently in
an ES module or browser console. Use the [SDK API Reference](../sdk-reference/index.md)
for full signatures.

To try an operation, a format conversion, or detection interactively, use the
[Playgrounds](../playgrounds/index.md).

## Run one operation

Pass the operation ID, input, and optional arguments to `executeOperation`. It returns a
promise for the output string. Here `Radix` selects hexadecimal output.

```js
const hex = await DecodeBox.executeOperation("to-base", "255", { Radix: 16 });
console.log(hex); // ff
```

## Run a recipe

Pass input first to `bake`. Each step takes the previous step's output. Invalid input or an
unknown operation can reject the call before execution. If a valid step fails during execution,
the promise resolves with an `error` containing the zero-based `stepIndex` and a message.

```js
const result = await DecodeBox.bake("SGVsbG8=", [
  { opId: "from-base64" },
  { opId: "reverse" },
]);
if (result.error) throw new Error(`Step ${result.error.stepIndex}: ${result.error.message}`);
console.log(result.output); // olleH
```

## Detect a format

Use `detect` to see which formats fit a sample and why. Look at a candidate's evidence before
choosing its suggested steps. An empty array means no candidates were found.

```js
const candidates = await DecodeBox.detect("SGVsbG8sIHdvcmxkIQ==");
const base64 = candidates.find(candidate => candidate.id === "from-base64");
if (base64) console.log(base64.format, base64.preview, base64.evidence[0]?.detail);
```

## Follow decoded layers

`autoDecode` returns the input as the root layer. Inspect its children for decoded output and
the steps that led there. A layer can have no children.

```js
const root = await DecodeBox.autoDecode("SGVsbG8sIHdvcmxkIQ==", { maxDepth: 2 });
for (const layer of root.children) {
  console.log(layer.format, layer.output); // Base64 Hello, world!
}
```

## Identify a file signature

Use `identify` when you want to name a signature or hash. It returns possible matches and
their reasons, or `null` if nothing matches. These eight bytes are a PNG signature.

```js
const signature = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const identification = await DecodeBox.identify(signature);
console.log(identification?.matches[0]?.name ?? "Unknown"); // PNG image
```

## Find indicators in text

`analyse` collects indicators and findings across the layers it visits. Use an indicator's
`path` to locate it in the source and `defanged` for a display-friendly value.

```js
const analysis = await DecodeBox.analyse("Visit https://example.org/help", { maxNodes: 16 });
for (const indicator of analysis.indicators) {
  console.log(indicator.kind, indicator.defanged, indicator.path);
}
```

## Get decoded layers and analysis together

Use `inspect` when you need both results for the same input. It passes the decoded chain to
the analysis. Supply options for each pass under its own key.

```js
const inspection = await DecodeBox.inspect("SGVsbG8sIHdvcmxkIQ==", {
  decode: { maxDepth: 2 },
  analyse: { maxNodes: 16 },
});
console.log(inspection.root.children[0]?.output); // Hello, world!
console.log(inspection.analysis.nodes); // Number of nodes visited by the analysis
```

## Find a flag in a practice sample

`hints` returns a report with discovered flags, suggested next steps, and the paths where they
apply. Here the sample contains the text `flag{demo}` encoded in Base64.

```js
const report = await DecodeBox.hints("ZmxhZ3tkZW1vfQ==", { format: "flag", maxDepth: 3 });
for (const flag of report.flags) console.log(flag.text, flag.path); // flag{demo} Base64
```

## Discover operation arguments

Use `getOperation(id)` to read argument names, types, and defaults. Use `listOperations()` to
discover the full catalogue.

```js
const operation = DecodeBox.getOperation("to-base");
console.table(operation?.args ?? []);
```

Use the argument names as keys, including their spelling and case. Scalar arguments take a
string, number, or boolean. For a `toggleString` argument, pass `{ value, format }` to specify
its format. Omitted arguments use the operation defaults.

## Discover codecs

Filter the catalogue by `codec.directions` to find operations that encode or decode data.
Operations without `codec` still work by ID. A direction alone does not guarantee an inverse
operation for Swap.

```js
const decoders = DecodeBox.listOperations().filter(
  (operation) => operation.codec?.directions.includes("decode"),
);
console.log(decoders.map((operation) => operation.id));
```

For a codec that supports both directions, `directionArgument` names the option that selects
the direction. Pass the exact option value from the argument definition.

```js
const operation = DecodeBox.getOperation("parity-bit");
const selector = operation.args.find((arg) => arg.name === operation.codec.directionArgument);
const decode = selector.options.find((value) => value.toLowerCase() === "decode");
const result = await DecodeBox.executeOperation(operation.id, "001000001", {
  [selector.name]: decode,
});
console.log(result); // OK: A
```
