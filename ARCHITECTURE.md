# DecodeBox architecture

The browser workbench and the JavaScript SDK share one [engine](src/engine/).
The workbench manages user interaction and schedules work. The SDK accepts calls from
other programs. Both use the same operation IDs, argument definitions and recipe executor.

## Follow a recipe

Paste `Ymx1ZQ%3D%3D` into the workbench. **URL Decode** produces `Ymx1ZQ==`, then
**From Base64** produces `blue`. The SDK runs the same steps by ID.

```js
import DecodeBox from './dist/sdk/decodebox.mjs'

const result = await DecodeBox.bake('Ymx1ZQ%3D%3D', [
  { opId: 'url-decode' },
  { opId: 'from-base64' }
])
console.log(result.output) // blue
```

```mermaid
flowchart TD
    UI[Workbench] --> Store[Recipe state]
    Store -->|Local or Web Worker| Bake[Recipe executor]
    SDK[JavaScript SDK] --> Bake
    Bake --> Registry[Operation registry]
    Registry --> Ops[Operation implementations]
```

1. The [store](src/store/useStore.ts) encodes the input and passes the recipe to the
   [browser engine](src/engine/index.ts). Its [worker client](src/engine/worker/client.ts)
   can move larger jobs to a Web Worker. A standalone file opened via `file:` runs locally
   on the main thread.
2. The [SDK](src/sdk/index.ts) prepares arguments and calls the engine directly.
   A call to `executeOperation` runs a one-step recipe.
3. The [executor](src/engine/core/bake.ts) looks up each operation in the
   [registry](src/engine/operations/index.ts). Both decoders in this example live in
   [dataFormat.ts](src/engine/operations/dataFormat.ts).

## Where to make a change

| Task | Start here |
| --- | --- |
| Change how a step runs | [Operations](src/engine/operations/) and [engine tests](src/engine/tests/) |
| Improve a format suggestion | [Detection](src/engine/detection/) |
| Explain a finding or change a report | [Analysis](src/engine/analysis/) or [CTF](src/engine/ctf/) |
| Edit a pane or a label | [Panes](src/components/panes/) and [English strings](src/i18n/en.ts) |
| Change recipe sharing | [Share links](src/lib/share.ts) and [recipe serialization](src/lib/recipes.ts) |
| Support a runtime capability | [Runtime providers](src/engine/runtime/) for browsers and GraalJS |

## Boundaries worth preserving

- **Bytes and text.** The SDK represents binary input as one character per byte.
  An operation can return bytes that need an explicit character decoding step.
  Check the [byte helpers](src/engine/core/bytes.ts) before converting text.
- **Shared recipes.** Operation IDs and argument names appear in saved recipes and SDK
  calls. Check existing recipes before renaming either. Share links can contain sensitive
  arguments even when the input is omitted. See [Security & Privacy](README.md#security--privacy).
- **Generated references.** The [portal generator](docs/scripts/generate.mjs) reads the
  built SDK and its declarations. Edit operation metadata or SDK comments at the source,
  then [rebuild the portal](CONTRIBUTING.md#check-your-change).
