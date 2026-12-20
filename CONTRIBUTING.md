# Contributing to OWASP DecodeBox

Welcome! If you can show us where a recipe goes wrong, you can help us fix it.
You can also test a proposed change, improve a guide, or contribute code.

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). For questions, join
[OWASP Slack](https://owasp.org/slack/invite) and ask in `#decodebox`.

## Before you start

**Report suspected vulnerabilities privately** using [SECURITY.md](SECURITY.md).
Use synthetic data in public examples. Check screenshots and recipe arguments for secrets.

Search [issues][issues] and [pull requests][pulls] for related work.

- **Reporting a bug?** [Open an issue][forms] with a small input, the recipe, and the expected
  and actual outputs. If you want to implement the fix, tick the assignment box on the form.
  A maintainer will confirm the assignment in the issue.
- **Picking up an issue?** Check the assignee and recent comments. Share your proposed approach
  and ask for assignment. **Wait for a maintainer to assign the issue or confirm in the thread
  before starting the implementation.**
- **Already assigned or requested?** Offer to reproduce the bug, test the proposed fix,
  or agree on a split with the contributor and a maintainer before opening another PR.
- **Found overlapping work after you started?** Share what you have in the issue so the
  maintainer can coordinate the next step and make sure everyone gets credit.

You can reproduce a bug, review a PR, or suggest a small documentation correction at any time.
If you discuss a change on Slack, record the agreed scope in the GitHub issue.

## What makes a useful report?

Here is a short report based on [a bug fixed in #129](https://github.com/OWASP/DecodeBox/pull/129).

| Field | Example |
| --- | --- |
| Input | `1234567😀x` |
| Recipe | **Wrap lines** with **Width** set to `8` |
| Expected | Line one ends with the emoji. Line two contains only `x`. |
| Observed | A replacement character appears on each line. |
| Environment | Include your browser or Node.js version and the DecodeBox build you tested. |

For a detection issue, include a similar input that should stay unmatched.
For a new operation, link the specification and give an input with its expected output.
Discuss new runtime dependencies in an issue before adding them.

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
  malformed input.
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
4. Check CI and push review fixes to the same branch. Reply with what changed and which
   tests you ran. Credit collaborators whose code or tests you included.

See the [OWASP contribution guidelines][owasp] and [contributor agreement][dco].

[issues]: https://github.com/OWASP/DecodeBox/issues
[pulls]: https://github.com/OWASP/DecodeBox/pulls
[forms]: https://github.com/OWASP/DecodeBox/issues/new/choose
[dco]: https://policy.owasp.org/operational/projects#contributor-agreement
[owasp]: https://github.com/OWASP/.github/blob/master/CONTRIBUTING.md
