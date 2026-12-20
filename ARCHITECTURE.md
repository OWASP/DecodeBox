# DecodeBox architecture

The browser workbench and the JavaScript SDK share one [engine](src/engine/).
The workbench manages user interaction and schedules work. The SDK accepts calls from
other programs. Both use the same operation IDs, argument definitions, and recipe executor.

## Follow a recipe

The [README example](README.md#how-it-works) runs **URL Decode** followed by **From Base64**.
To run the same recipe with the SDK, use Node.js 24 and run `npm ci` and `npm run build:sdk`
from the repository root. Save the following as `example.mjs` there and run `node example.mjs`.

```js
import DecodeBox from './dist/sdk/decodebox.mjs'

await DecodeBox.ready
const result = await DecodeBox.bake('Ymx1ZQ%3D%3D', [
  { opId: 'url-decode' },
  { opId: 'from-base64' }
])
console.log(result.output) // blue
```

```mermaid
flowchart TD
    UI[Workbench] --> Store[Recipe state]
    Store -->|Main thread or Web Worker| Bake[Recipe executor]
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

## Source tree

- [`src/`](src/)
  - [`app/`](src/app/) starts the React workbench.
  - [`components/`](src/components/) renders the panes and results.
  - [`hooks/`](src/hooks/) includes the input watcher that schedules analysis.
  - [`store/`](src/store/) holds workbench state and coordinates recipe runs.
  - [`lib/`](src/lib/) handles saved recipes, recipe text, and share links.
  - [`i18n/`](src/i18n/) holds interface strings and [`styles/`](src/styles/) contains the CSS.
  - [`engine/`](src/engine/) contains the shared processing code.
    - [`core/`](src/engine/core/) executes recipes and handles byte and text conversions.
    - [`operations/`](src/engine/operations/) defines and registers transformations.
    - [`detection/`](src/engine/detection/) identifies formats and explores decoding paths.
    - [`analysis/`](src/engine/analysis/) collects findings and generates reports.
    - [`ctf/`](src/engine/ctf/) finds flags and ranks hints.
    - [`runtime/`](src/engine/runtime/) provides platform-specific capabilities.
    - [`worker/`](src/engine/worker/) moves work off the browser's main thread.
    - [`tests/`](src/engine/tests/) covers the engine and its operations.
  - [`sdk/`](src/sdk/) exposes the JavaScript API.
- [`tests/sdk-types/`](tests/sdk-types/) checks the published TypeScript declarations.
- [`scripts/`](scripts/) builds and verifies the SDK and prepares the site for publication.
- [`docs/`](docs/) contains the developer portal and its reference generator.

## Compatibility and data handling

- **Bytes and text.** The SDK represents binary input as one character per byte.
  An operation can return bytes that need an explicit character decoding step.
  Check the [byte helpers](src/engine/core/bytes.ts) before converting text.
- **Saved and shared recipes.** Operation IDs and argument names appear in
  [saved recipes](src/lib/recipes.ts) and SDK calls. Check existing recipes before renaming either.
  [Share links](src/lib/share.ts) can contain sensitive arguments even when the input is omitted.
  See [Security & Privacy](README.md#security--privacy).
- **Generated references.** The [portal generator](docs/scripts/generate.mjs) reads the
  built SDK and its declarations. Edit operation metadata or SDK comments at the source,
  then [rebuild the portal](CONTRIBUTING.md#check-your-change).
