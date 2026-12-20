# <img src="public/favicon.svg" width="32" height="32" alt=""> OWASP DecodeBox

[![OWASP Incubator](https://img.shields.io/badge/OWASP-Incubator-blue.svg)](https://owasp.org/projects/decodebox)
[![Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

DecodeBox is a browser-based workbench for encoding and decoding data. Paste text or open
a file to identify its format, see why it matched, and decode it one layer at a time.

**[Launch DecodeBox](https://decodebox.owasp.org/)** ·
[Documentation](https://decodebox.owasp.org/docs/) ·
[Contribute](#how-to-contribute)

## Features

- **Recipes** — Chain [operations][operations], inspect each step, and reuse the recipe.
- **Security analysis** — Extract IP addresses, domains, and hashes from decoded layers.
- **CTF tools** — Find flags, follow hints, and export a Markdown report.
- **JavaScript SDK** — Run the same recipes in a browser or Node.js.
- **Offline use** — Select **Download DecodeBox** to save the app as a single HTML file.

<details>
<summary>Watch the workbench demo</summary>

<!-- markdownlint-disable MD033 -->
<video controls
  src="https://github.com/user-attachments/assets/4368a144-d0b9-47d5-8ddd-a4c3408090bf"></video>
<!-- markdownlint-enable MD033 -->

</details>

<details>
<summary>Watch the JavaScript SDK demo</summary>

<!-- markdownlint-disable MD033 -->
<video controls
  src="https://github.com/user-attachments/assets/43e5bfe0-0471-483b-82f4-1338fc1866eb"></video>
<!-- markdownlint-enable MD033 -->

</details>

## Security & Privacy

Analysis runs locally. Before sharing a recipe, remove sensitive arguments such as keys.
Anyone with the link can read them even if you leave out the input.

[Report vulnerabilities privately](SECURITY.md). Download a fresh offline copy after security fixes.

## How to Contribute

[Report a bug][issues], test a fix, or join `#decodebox` on [OWASP Slack][slack].
Before writing code, read the [contribution guide](CONTRIBUTING.md) and wait for a
maintainer to confirm the assignment.

[Architecture](ARCHITECTURE.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md)

**Project Leader** · [Mohammad Hossein Sadeghian](https://github.com/m4sh-wacker)

[operations]: https://decodebox.owasp.org/docs/operations/
[issues]: https://github.com/OWASP/DecodeBox/issues/new/choose
[slack]: https://owasp.org/slack/invite
