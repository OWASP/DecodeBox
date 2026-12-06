# DecodeBox documentation progress

All five documentation phases are complete on `docs/developer-portal-overhaul` in
[PR #74](https://github.com/OWASP/DecodeBox/pull/74), ready for review.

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

## Phase 3 — SDK API Reference

Continued from Phase 2 commit `bb6037d` on the same branch and draft PR. All ten Phase 2
GitHub checks passed.

### Completed work and modified files

- `src/sdk/index.ts` supplies JSDoc for `executeOperation`, `bake`, `detect`, `autoDecode`,
  `identify`, `analyse`, `inspect`, `hints`, `listOperations`, `getOperation`, and `capabilities`.
  It also describes `Input`, `Arguments`, `Step`, `DecodeBoxError`, readiness, and build metadata.
- `docs/sdk/api-reference.md` introduces the reference and shows how to derive result types
  from method signatures. Return-value fields are documented on the methods that produce them.
- `docs/scripts/generate.mjs` groups methods by task and builds the sidebar from TypeDoc's
  navigation. SDK error properties appear before inherited helpers, preserving existing bookmarks.
- `docs/scripts/check-browser.mjs` follows a reference index link to the operation example and
  its error-class documentation. `CODEX_DOCS_PROGRESS.md` records this handoff.
- The existing scripts rebuilt `dist/sdk/decodebox.d.mts`, the index and 20 symbol pages under
  `docs/content/sdk-reference/`, `docs/generated/reference.json`, and `dist/docs/`.
  These are generated, Git-ignored outputs.

### Verification

- Compared complete pre- and post-change declarations with the TypeScript printer, omitting
  comments. All 55 top-level statements and their contents matched. The classic and ESM runtime
  files were byte-identical across builds at the same commit ID.
- Ran 13 JavaScript examples from the generated pages, including every public method and the
  error-handling example. Compiled and ran all three TypeScript examples with strict NodeNext
  resolution. Verified that the generated sidebar links to each of the 20 symbol pages once.
- Root and docs typechecks, root lint and build, SDK distribution checks, TypeDoc generation,
  Markdown lint, and all 1,319 unit tests in 79 files passed. The portal build verified 542
  HTML pages and 504 operations. All 538 published paths, 1,030 published heading IDs, and
  1,621 current internal fragment links resolved.
- Chrome portal smoke tests passed on Vite preview, Rspress dev, and plain static hosting.
  The existing Vite chunk-size warning remains. The docs audit passed its high-severity threshold
  with the three previously recorded moderate findings.

**Next phase — Phase 4, Extensions and ZAP.** Await its instructions and continue on the same
branch and draft PR. Phase 5 covers Playgrounds and Final QA.

## Phase 4 — Extensions and ZAP

Started at the clean, pushed Phase 3 commit `ced8d9c`. All ten Phase 3 PR checks passed.

### Completed pages and modified files

- `docs/content/extensions/index.md` lists ZAP as available. Burp Suite, Chrome, and Firefox
  remain unlinked possibilities. `docs/content/extensions/zap/index.md` covers installation,
  configuration, workbench usage, SDK trust, runtime compatibility, and troubleshooting.
- `docs/rspress.config.ts` adds the guide to the Extensions sidebar. `docs/content/guide/graaljs.md`
  and `docs/sdk/integrations.md` retain their ZAP bookmarks and point to the guide. The existing
  Script Console example now lives with the ZAP-specific instructions.
- `docs/scripts/check-browser.mjs` covers the new route, overview, sidebar, and GraalJS bookmark.
  This file records the evidence and handoff.

### Verified release and limitations

- Inspected the independent [v0.1.2 alpha release][zap-release], tagged source `8d2e1e1`,
  both READMEs (tag and current main), CI, and the downloaded package's `ZapAddOn.xml`.
  The 513,801-byte `.zap` matched the release asset SHA-256
  `922f4ead8dfab8eccccc3e17ee7ff23a1e024ef0e7b31a0b1bb1ff4476c45de3`.
- The package declares ZAP >= 2.16.0 and ZAP add-on `graaljs` >= 0.9.0. Upstream CI for
  the tag passed on ZAP 2.16.0 and 2.17.0 with Java 17. Runtime results below qualify those
  minimum declarations for the published SDK.
- Hosted and Self-hosted load the classic SDK. The exact official HTTPS origin uses JVM TLS and
  skips pin enforcement. A custom source requires a matching pin or explicit digest approval.
  The cache needs a server response. Signed-manifest support has no settings or startup path.
  A bundled offline SDK is proposed in [external PR #6][zap-offline], outside v0.1.2.

### Verification

- Cross-checked the File menu and dependency installation with ZAP's desktop manual. ZAP's
  local-file installer registered the downloaded package in an isolated 2.17.0 process.
- ZAP 2.17.0 with GraalJS add-on 0.12.0 loaded the official `/api` and a pinned loopback copy.
  With 0.14.0, the loopback test also passed. Both ran the packaged engine and the standalone
  script, decoded `Hello ZAP`, rejected a bad pin, and kept the active runtime. The published
  bundle reported API 1.0.0, engine 0.3.5, and 504 operations.
- At the declared minimum (ZAP 2.16.0 and GraalJS 0.9.0), the same SDK failed initialization
  with `ReferenceError: "Symbol" is not defined`. The guide records the affected combination.
- Docs build, docs typecheck, root lint, and Markdown lint passed. The portal check covered 543
  HTML pages and 504 operations. All 538 published routes, 1,030 published heading IDs, and
  1,636 current internal fragment links resolved. All nine external guide links returned HTTP 200.
- Chrome smoke tests passed on Rspress dev, Vite preview, and plain static hosting. Verified
  mobile sidebar navigation and guide layout at 360, 768, 1024, and 1440 pixels.

**Next phase — Phase 5, Playgrounds and Final QA.** Await instructions and continue on the
same branch and draft PR.

[zap-release]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/releases/tag/v0.1.2
[zap-offline]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/pull/6

### Phase 4 review follow-up

- `docs/content/extensions/zap/index.md` directs installers to the latest `.zap` release asset
  and links to the official add-on repository. The compatibility results above cover v0.1.2.
- `docs/content/extensions/index.md` links separately to the guide and source repository and
  invites developers to submit independently maintained integrations through DecodeBox Issues.
- Reviewed both pages and the final diff. The only local check was `git diff --check` (passed).
  Phase 5 awaits instructions on the same branch and PR.

## Phase 5 — Developer Portal Playgrounds

Started at `352ba41` with all ten PR checks green. Under `docs/content/`, the existing
`operations-explorer/index.mdx`, `encoding-decoding/index.mdx`, and `detection/index.mdx`
now explain their inputs, controls, and results below the interactive tools. The overview in
`playgrounds/index.md` and the SDK guide in `guide/examples.md` link the workflows together.

- Checked the instructions against the playground components, shared operation runner, SDK
  reference, and sample input. The static-site Chrome smoke check passed for all three labs,
  including Base64 decoding, detection evidence, file input, and the radix-16 round trip.
- The docs build verified 543 pages and 504 operations. All 538 published routes and 1,030
  published heading IDs were retained. All 1,645 internal fragment links resolved.

The five-phase overhaul is ready for PR review. There is no further phase scheduled.
