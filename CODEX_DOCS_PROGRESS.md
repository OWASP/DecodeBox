# DecodeBox documentation progress

Current handoff — Phase 2 is complete on `docs/developer-portal-overhaul` in
[draft PR #74](https://github.com/OWASP/DecodeBox/pull/74). Phase 3 awaits instructions.

## Phase 1 — Information architecture

Branch `docs/developer-portal-overhaul` starts at the merge of
[PR #72](https://github.com/OWASP/DecodeBox/pull/72), commit `c0038d6`.
Phase 1 is complete in [draft PR #74](https://github.com/OWASP/DecodeBox/pull/74).
Reuse this branch and PR for all subsequent phases.

### Completed work and decisions

- Grouped navigation under Guides, Reference, Playgrounds, and Extensions. Open DecodeBox
  remains in the header and mobile menu.
- Added `/docs/playgrounds/` to help readers choose a lab and `/docs/extensions/` to identify
  ZAP as the available integration. Burp Suite, Chrome, and Firefox appear as possibilities.
- Added guide entry points for SDK distribution and development. Distribution links to the
  existing version and checksum instructions and changelog. Development links to the existing
  contribution guidelines, which cover a single section of the project README.
- Kept the published paths and heading fragments. Rspress still builds the SDK reference
  from TypeDoc and the operation catalogue from SDK metadata.

### Changed files

- `docs/rspress.config.ts` defines navigation. `docs/scripts/generate.mjs` names the catalogue.
- `docs/content/index.mdx` and `docs/content/detection/index.mdx` use the new labels.
- Guide changes under `docs/content/guide/` cover `index.md`, `graaljs.md`, `sdk-distribution.md`,
  and `development.md`. The repository reference pointer is `docs/sdk/api-reference.md`.
- `docs/content/playgrounds/index.md` and `docs/content/extensions/index.md` introduce each section.
- `docs/scripts/check-browser.mjs` tests navigation. `CODEX_DOCS_PROGRESS.md` records phase history.

### Verification

- Node 24.18.0. Root lint, typecheck, build, and all 1,319 tests in 79 files passed.
- `npm --prefix docs run build:site` and `npm --prefix docs run typecheck` passed. The build
  generated 21 SDK declarations and verified 542 HTML pages, their links, and 504 operations.
- Compared the build with the published `gh-pages` tree for `c0038d6`. All 538 HTML paths and
  1,030 heading IDs survived. All 1,525 internal fragment links resolved.
- Chrome smoke tests passed on Vite preview, Rspress dev, and a plain static server. Covered
  navigation, sidebar traversal, search, refresh, SDK execution, and clipboard actions.
- Checked eight contextual sidebars. Both overview pages and the Open DecodeBox link fit at
  viewport widths of 360, 768, 1024, and 1440 pixels.
- Markdown lint passed on 21 authored files. The docs dependency audit passed the high threshold.

### Known issues and remaining work

The existing docs dependency audit reports three moderate findings in the TypeDoc dependency
chain. The existing Vite chunk-size warning also appeared during the root build.

**Phase 2 — Guides and SDK Distribution** is next. Await its instructions, then continue on
this branch and the same draft PR. Phase 3 covers SDK API Reference, Phase 4 covers Extensions
and ZAP, and Phase 5 covers Playgrounds and Final QA.

## Phase 2 — Guides and SDK Distribution

Started from the clean, pushed Phase 1 head `91c1bc5`. All ten Phase 1 GitHub checks passed.

### Completed pages and modified files

- Changes under `docs/content/guide/` cover `quick-start.md`, `browser.md`, `node.md`,
  `graaljs.md`, `sdk-distribution.md`, `examples.md`, and `development.md`.
- `docs/README.md` points contributors to Development for checkout, build, and verification.
  `docs/sdk/README.md` points SDK consumers to the distribution guide.
- Moved the existing ZAP notes to `docs/sdk/integrations.md` and linked them from
  `docs/content/extensions/index.md`. The published GraalJS `#zap` bookmark leads readers to
  Extensions. `docs/scripts/check-browser.mjs` exercises that path. Phase history is in this file.

### Published SDK and examples

- Fetched all seven latest paths over HTTPS and matched the bytes to the published tree.
  The classic aliases are `/api`, `/api.js`, `/sdk/decodebox.js`, and `/sdk/v1/decodebox.js`.
  The ESM aliases are `/sdk/decodebox.mjs` and `/sdk/v1/decodebox.esm.js`.
  The declarations are at `/sdk/decodebox.d.mts`. All returned HTTP 200.
- Checked the alias map, build script, SDK source and declarations, Pages deployment, and
  release workflows. The live bundle reported API `1.0.0`, engine `0.3.5`, build `c0038d66e0b0`.
  Ran the guide's archive commands for `0.3.0`. All three SHA-256 digests matched.
  That archive predates `buildId`.
- Ran the authored examples for all eight requested methods and the argument lookup on Node
  24.18.0 against the published ESM bundle. Verified recipe and operation failure handling.
  The CLI printed `Hello` for valid input and exited 1 with `OPERATION_FAILED` for invalid input.
- In Chrome, verified the hosted quick start, its unknown-operation message, hosted classic and
  ESM imports, the local classic and self-hosted ESM examples, and the invalid-radix error.
  Both TypeScript snippets compiled under strict checking and ran with the published module.
  GraalJS 25.0.2 on the JVM returned the expected SHA-256 digest of `abc`.

### Verification and next phase

- Root build and lint, docs build and typecheck, Markdown lint on 21 files, and all 17 SDK
  tests passed. The portal check verified 542 HTML pages and 504 operations. All 538 published
  HTML paths, 1,030 heading IDs, and 1,567 current internal fragment links resolved.
- Chrome portal smoke tests passed on Rspress dev, Vite preview, and plain static hosting.
  SDK distribution checks passed locally and for the live archive. Chrome executed all six
  latest script URLs and both archived bundles.
- The docs audit passed the high-severity threshold with three existing moderate findings.
  The root build still emits the existing Vite chunk-size warning.

**Next phase — Phase 3, SDK API Reference.** Continue on this branch and draft PR after
receiving instructions. Phase 4 covers Extensions and ZAP. Phase 5 covers Playgrounds and Final QA.
