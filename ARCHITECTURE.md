# OWASP DecodeBox Architecture

The browser workbench and the JavaScript SDK share one [engine](src/engine/).
Both use the same operation IDs, argument definitions, and recipe executor.

## Recipe Execution

A recipe passes the output of each operation to the next. For example, **URL Decode** turns
`Ymx1ZQ%3D%3D` into `Ymx1ZQ==`, then **From Base64** returns `blue`.

```mermaid
flowchart TD
    UI[Workbench] --> Store[Recipe state and input encoding]
    Store --> Client[Browser engine]
    Client -->|Local| Bake[Recipe executor]
    Client -->|Large input| Worker[Web Worker]
    Worker --> Bake
    SDK[JavaScript SDK] -->|Prepared steps| Bake
    Bake --> Registry[Operation registry]
    Registry --> Ops[Operation implementations]
```

**Workbench.** The [store](src/store/useStore.ts) encodes the input and sends the recipe
to the [browser engine](src/engine/index.ts). This short example runs on the main thread.
The [worker client](src/engine/worker/client.ts) can offload larger inputs. It falls back to
local execution if a worker is unavailable, including when you open the standalone file
via `file:`.

**SDK.** The [SDK](src/sdk/index.ts) validates the input, prepares the arguments and calls
the executor directly. A call to `executeOperation` runs a one-step recipe.
See the [Developer Portal](https://decodebox.owasp.org/docs/) for SDK examples.

**Shared execution.** The [executor](src/engine/core/bake.ts) looks up each operation in the
[registry](src/engine/operations/index.ts). Both `url-decode` and `from-base64` live in
[dataFormat.ts](src/engine/operations/dataFormat.ts).

## Detection and Analysis

[Detection](src/engine/detection/detect.ts) ranks possible formats by confidence.
[Auto Decode](src/engine/detection/autoDecode.ts) uses those candidates to unwrap successive
layers. [Inspection](src/engine/inspect.ts) passes the decoded layers to
[analysis](src/engine/analysis/index.ts) so it can reuse the results when looking for
indicators and security findings.

## Debugging

| Symptom | First place to check |
| --- | --- |
| A recipe fails in both the workbench and SDK | Check the failing step in `result.error`, then its implementation and [engine tests](tests/engine/). |
| Only the workbench output is wrong | Compare the input encoding and steps in the [store](src/store/useStore.ts) with the SDK input. |
| Only a shared recipe behaves differently | Compare the operation IDs, arguments, and format toggles in [share.ts](src/lib/share.ts). |
| Only the UI, layout, or text is wrong | Check [components](src/components/), the [translation map](src/i18n/en.ts), and [theme.css](src/styles/theme.css). |

## Adding an Operation

1. Define an [operation](src/engine/operations/types.ts) with a unique name, a stable
   kebab-case ID, searchable aliases, typed arguments, and a `run` function. Write a description
   of at least 16 characters ending with a period.
2. Add it to an existing operation list, such as `networkOperations` in
   [network.ts](src/engine/operations/network.ts). If you create a new list, import it in
   [the registry](src/engine/operations/index.ts) and spread it into `OPERATIONS`.
3. Make sure `category` exactly matches an entry in
   [`CATEGORY_ORDER`](src/engine/operations/categories.ts). If the category is new, add its name
   to that array in the desired display order.
4. Test the operation in a recipe, following the [network tests](tests/engine/network.test.ts).
   To verify registration, run the [catalogue tests](tests/engine/catalogue.test.ts)
   with `npm test -- --run tests/engine/catalogue.test.ts`.

## Source Tree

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
  - [`sdk/`](src/sdk/) exposes the JavaScript API.

- [`tests/`](tests/) contains automated tests grouped by application area.
  - [`app/`](tests/app/) covers application-level tests.
  - [`components/`](tests/components/) covers UI component tests.
  - [`engine/`](tests/engine/) covers the engine and its operations.
  - [`hooks/`](tests/hooks/) covers React hooks.
  - [`lib/`](tests/lib/) covers library functionality.
  - [`sdk/`](tests/sdk/) covers SDK functionality.
  - [`store/`](tests/store/) covers application state management.
  - [`scripts/`](tests/scripts/) covers SDK distribution tooling tests.
  - [`sdk-types/`](tests/sdk-types/) checks the published TypeScript declarations.

- [`scripts/`](scripts/) builds and verifies the SDK and prepares the site for publication.
- [`docs/`](docs/) contains the developer portal and its reference generator.

## Compatibility and Data Handling

- **Bytes and text.** The SDK represents binary input as one character per byte.
  An operation can return bytes that need an explicit character decoding step.
  The [registry](src/engine/operations/index.ts) wraps selected text operations in
  `asTextOperation`. Check the [byte helpers](src/engine/core/bytes.ts) and test the
  complete recipe with both UTF-8 and raw bytes when changing a conversion.
- **Saved and shared recipes.** Operation IDs and argument names appear in
  [saved recipes](src/lib/recipes.ts) and SDK calls. Check existing recipes before renaming either.
  [Share links](src/lib/share.ts) can contain sensitive arguments even when the input is omitted.
  See [Security & Privacy](README.md#security--privacy).
- **Generated references.** The [portal generator](docs/scripts/generate.mjs) reads the
  built SDK and its declarations. Edit operation metadata or SDK comments at the source,
  then [rebuild the portal](CONTRIBUTING.md#check-your-change).
