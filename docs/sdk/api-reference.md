# DecodeBox SDK reference

The reference describes the exports of the distributed ES module. Its default export is the same
SDK object that the classic script exposes as `globalThis.DecodeBox`. Follow the
[quick start](https://decodebox.owasp.org/docs/guide/quick-start.html) to load it, then
await `DecodeBox.ready` before running the examples.

Use the operation methods when you know the transformation. For unknown input, `detect` suggests
formats, `identify` recognizes signatures, and `autoDecode` follows a decoding chain. Use
`analyse` to collect indicators and findings, or `inspect` when you also need the decoded layers.

## Working with result types

TypeScript infers the result of each call. Import exported types like `Analysis` directly from
the module, or derive an application-local type from an exported method when a type is not
exported separately. For example, with the module and its declarations saved in `sdk/`:

```ts
import DecodeBox, { type Analysis } from "./sdk/decodebox.mjs";

type DetectionCandidate = Awaited<ReturnType<typeof DecodeBox.detect>>[number];

const report: Analysis = await DecodeBox.analyse("SGVsbG8=");
```

The method pages describe the fields you can read. The ES module also exports the types
`Input`, `Arguments`, `Step`, `Analysis`, `BakeResult`, `OperationDef`, `CodecDirection`, and
`CodecMetadata`, and the error class `DecodeBoxError`.
