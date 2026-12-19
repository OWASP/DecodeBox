# Contributing to OWASP DecodeBox

A small example that reproduces a decoding error is a useful contribution. You can also
improve a guide, review a pull request or add a test for an existing operation.

## Before you start

- Search [issues](https://github.com/OWASP/DecodeBox/issues) and
  [pull requests](https://github.com/OWASP/DecodeBox/pulls) for related work.
  If you want to work on an open issue, leave a comment so others can coordinate with you.
- [Choose an issue form](https://github.com/OWASP/DecodeBox/issues/new/choose) for a bug,
  detection problem, feature or new operation. For a decoding error, include a small synthetic
  input, the recipe, and the expected and actual output.
- Report suspected vulnerabilities privately through [SECURITY.md](SECURITY.md).
  Keep credentials and real user data out of examples, screenshots and share links.

## Run locally

Fork the repository and clone your fork. From the repository root, use Node.js 24
(the version in [.nvmrc](.nvmrc)) and npm.

```sh
git switch -c fix/decoder-example
npm ci
npm run dev
```

Open the local URL printed by Vite. The [architecture guide](ARCHITECTURE.md) traces a
recipe from the workbench and the SDK to the same engine code.

## Check your change

For a bug fix, first reproduce the failure in a focused test. For example, to run the
[data format tests](src/engine/tests/dataformat.test.ts) once, use
`npm test -- --run src/engine/tests/dataformat.test.ts`.

For application changes, run the following checks from the repository root.

```sh
npm run lint
npm run typecheck
npm test -- --run
npm run build
```

- **Operations.** Follow a nearby implementation in [operations](src/engine/operations/).
  Use a stable kebab-case ID, searchable aliases and typed arguments. Check registration in
  [the catalogue](src/engine/operations/index.ts). Test a typical input, an edge case and
  malformed input. For detection, include a similar input that should stay unmatched.
- **Interface.** Use the [translation map](src/i18n/en.ts). Check keyboard navigation,
  focus, both themes and right-to-left layout. Include screenshots for visible changes.
- **SDK.** After the build, run `npm run check:sdk-dist` and `npm run test:sdk-types`.
- **Developer portal.** After the root build, run `npm --prefix docs ci`,
  `npm --prefix docs run build:site` and `npm --prefix docs run typecheck`.
  For a Markdown-only edit, preview the changed pages and check their links.

## Open a pull request

Target `main` and use a descriptive title such as `fix(encoding): reject invalid digits`.
Keep the change focused, link the issue if there is one, and explain how you tested it in
the [pull request template](.github/pull_request_template.md). Discuss new runtime
dependencies in an issue before adding them.

Only submit work you have the right to contribute. See the [OWASP contribution guidelines][owasp],
the [contributor agreement][dco] and our [Code of Conduct](CODE_OF_CONDUCT.md).
For questions, join [OWASP Slack](https://owasp.org/slack/invite) and ask in `#decodebox`.

[dco]: https://policy.owasp.org/operational/projects#contributor-agreement
[owasp]: https://github.com/OWASP/.github/blob/master/CONTRIBUTING.md
