# DecodeBox documentation progress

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
