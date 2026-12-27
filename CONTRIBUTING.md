# Contributing to OWASP DecodeBox

We welcome bug reports, tests, documentation, and code. Follow the
[Code of Conduct](CODE_OF_CONDUCT.md) and join `#decodebox` on
[OWASP Slack](https://owasp.org/slack/invite) for questions.

## Before you start

**Report suspected vulnerabilities privately** using [SECURITY.md](SECURITY.md).
Use synthetic data in public examples. Check screenshots and recipe arguments for secrets.

Search [issues][issues] and [pull requests][pulls] for related work.

- **Reporting a bug?** [Open an issue][forms] with a minimal example. Tick the assignment box
  if you want to implement the fix.
- **Picking up an issue?** Check the assignee and recent comments. Describe your approach
  and request assignment. **Wait for a maintainer to assign the issue or confirm in the thread
  before writing code.**
- **Already requested or assigned?** Offer to test the fix. If work appears stalled,
  ask a maintainer in the issue before taking over.
- **Already started overlapping work?** Share your progress in the issue. Agree on a split
  with the contributor and a maintainer before opening another PR.

You can reproduce a bug, review a PR, or suggest a small documentation correction at any time.
Record decisions made on Slack in the GitHub issue.

## Development setup

Fork the repository and clone your fork. Use Node.js 24 (recommended, as specified in
[.nvmrc](.nvmrc)). Within 22.x, current ESLint dependencies require at least Node.js 22.13.0
(`package.json` declares `^22.12.0 || >=24.0.0`, though `22.12.0` fails `npm ci` with
`EBADENGINE` because `engine-strict=true` is set in [.npmrc](.npmrc)). Run these commands from
the repository root and choose a fitting branch name.

```sh
git switch -c fix/decoder-example
npm ci
npm run dev
```

Open the local URL printed by Vite. The [architecture guide](ARCHITECTURE.md) shows where
to find the code behind each step in a recipe.

## Check your change

For a bug fix, first write a test that reproduces the failure. Run it again after your fix.

For application changes, run the following checks from the repository root.

```sh
npm run lint
npm run typecheck
npm test -- --run
npm run build
```

### Test locations

Place new automated tests under the root `tests/` directory, grouped by the
application area they cover.

For example:

- Application tests belong in `tests/app/`.
- Component tests belong in `tests/components/`.
- Engine tests belong in `tests/engine/`.
- Hook, library, SDK and store tests belong in their corresponding directories.
- SDK distribution tests belong in `tests/scripts/`.

Keep SDK declaration tests in `tests/sdk-types/`, using their independent
TypeScript configuration.

Standalone tooling checks, including `cli/test/`, `scripts/browser/` and
`.github/scripts/`, should remain in their existing locations and retain
their dedicated execution commands.

- **Operations.** Follow the [registration steps](ARCHITECTURE.md#adding-an-operation).
  Use a stable kebab-case ID and test typical, boundary, and malformed inputs.
- **Interface.** Use the [translation map](src/i18n/en.ts). Check keyboard navigation,
  visible focus, both themes, and right-to-left layout.
- **Browser tests.** On a fresh checkout, install the Playwright browsers first (you can omit
  `--with-deps` on Windows and macOS), then run `npm run test:browser`:

  ```sh
  node node_modules/playwright-core/cli.js install --with-deps --only-shell chromium firefox webkit
  ```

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

Review the [OWASP contribution guidelines][owasp] and [contributor agreement][dco].
To sign off a commit under the [Developer Certificate of Origin](https://developercertificate.org/),
use `git commit -s` after reading the certificate and confirming it applies to your contribution.

[issues]: https://github.com/OWASP/DecodeBox/issues
[pulls]: https://github.com/OWASP/DecodeBox/pulls
[forms]: https://github.com/OWASP/DecodeBox/issues/new/choose
[dco]: https://policy.owasp.org/operational/projects#contributor-agreement
[owasp]: https://github.com/OWASP/.github/blob/master/CONTRIBUTING.md
