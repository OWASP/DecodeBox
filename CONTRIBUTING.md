# Contributing to OWASP DecodeBox

Welcome! If you can show us where a recipe goes wrong, you can help us fix it.
You can also test a proposed change, improve a guide, or contribute code.

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). For questions, join
[OWASP Slack](https://owasp.org/slack/invite) and ask in `#decodebox`.

## How can I contribute?

| Area | A useful first contribution |
| --- | --- |
| Testing | Reproduce an [open issue][issues] and share your browser version and results. |
| Bug reports | Share a minimal input and recipe, what you expected, and what you saw. |
| Detection | Show a missed format or a false positive and explain what the evidence should show. |
| New operations | Link a specification and give an input with its expected output. |
| Development | Add a regression test for a confirmed bug or review a [pull request][pulls]. |
| Documentation | Try a guide from a fresh checkout and improve a step that was hard to follow. |

**Report suspected vulnerabilities privately** using [SECURITY.md](SECURITY.md).
Use synthetic data in public examples. Check screenshots and recipe arguments for secrets.

## Before you start

Search [issues][issues] and [pull requests][pulls] for related work. If someone is already
working on the change, offer to test or review it. To pick up an open issue, leave a comment
so others can coordinate with you.

For something new, [choose an issue form][forms]. Discuss new runtime dependencies in an
issue before adding them.

## Development setup

Fork the repository and clone your fork. Use Node.js 24 as specified in [.nvmrc](.nvmrc)
and run these commands from the repository root. Choose a branch name that fits your change.

```sh
git switch -c fix/decoder-example
npm ci
npm run dev
```

Open the local URL printed by Vite. The [architecture guide](ARCHITECTURE.md) shows where
to find the code behind each step in a recipe.

## Check your change

For a bug fix, first write a test that reproduces the failure. Run it again after your fix.
For example, to run just the [data format tests](src/engine/tests/dataformat.test.ts), use
`npm test -- --run src/engine/tests/dataformat.test.ts`.

For application changes, run the following checks from the repository root.

```sh
npm run lint
npm run typecheck
npm test -- --run
npm run build
```

- **Operations.** Follow a nearby implementation in [operations](src/engine/operations/).
  Use a stable kebab-case ID, searchable aliases, and typed arguments. Check registration in
  [the catalogue](src/engine/operations/index.ts). Test a typical input, an edge case, and
  malformed input. For detection, include a similar input that should stay unmatched.
- **Interface.** Use the [translation map](src/i18n/en.ts). Check keyboard navigation,
  visible focus, both themes, and right-to-left layout.
- **SDK.** After the build, run `npm run check:sdk-dist` and `npm run test:sdk-types`.
- **Developer portal.** After the root build, run `npm --prefix docs ci`,
  `npm --prefix docs run build:site`, and `npm --prefix docs run typecheck`.
- **Repository Markdown.** Preview the rendered pages and check links, headings, and examples.

## Submit a pull request

1. Review your diff and keep it focused. Only submit work you have the right to contribute.
2. Push your branch to your fork and open a pull request against `OWASP/DecodeBox` on `main`.
   Use a descriptive title such as `fix(encoding): reject invalid digits`.
3. Fill in the [PR template](.github/pull_request_template.md). Link the issue if there is one,
   explain how you tested the change, and include screenshots in both themes for UI changes.
4. Check the CI results and push any follow-up fixes to the same branch.

See the [OWASP contribution guidelines][owasp] and [contributor agreement][dco].

[issues]: https://github.com/OWASP/DecodeBox/issues
[pulls]: https://github.com/OWASP/DecodeBox/pulls
[forms]: https://github.com/OWASP/DecodeBox/issues/new/choose
[dco]: https://policy.owasp.org/operational/projects#contributor-agreement
[owasp]: https://github.com/OWASP/.github/blob/master/CONTRIBUTING.md
