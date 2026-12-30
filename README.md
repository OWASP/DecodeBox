# OWASP DecodeBox

[![OWASP Project: Incubator](https://img.shields.io/badge/OWASP_Project-Incubator-blue.svg)](https://owasp.org/projects/decodebox)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Live Site](https://img.shields.io/badge/demo-decodebox.owasp.org-orange.svg)](https://decodebox.owasp.org/)
[![Client-side](https://img.shields.io/badge/processing-100%25_local-green.svg)](#security--privacy)

<p align="center">
  <a href="https://decodebox.owasp.org/docs/">Documentation</a> ·
  <a href="#how-to-contribute">Contributing</a> ·
  <a href="LICENSE">Apache-2.0 License</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<!-- markdownlint-disable MD033 -->
<table>
  <thead>
    <tr>
      <th width="50%" align="center">Developer Showcase</th>
      <th width="50%" align="center">Project Showcase</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center" valign="top">
        <video controls width="400"
               src="https://github.com/user-attachments/assets/43e5bfe0-0471-483b-82f4-1338fc1866eb"></video>
        <div align="center">
          <sub>JavaScript SDK · Node.js · Developer Ecosystem</sub>
        </div>
      </td>
      <td align="center" valign="top">
        <video controls width="400"
               src="https://github.com/user-attachments/assets/4368a144-d0b9-47d5-8ddd-a4c3408090bf"></video>
        <div align="center">
          <sub>Discover OWASP DecodeBox and its core capabilities.</sub>
        </div>
      </td>
    </tr>
  </tbody>
</table>
<!-- markdownlint-enable MD033 -->

DecodeBox helps you identify, encode, and decode data in your browser. Paste text or open
a file to see which formats match, inspect the evidence, and decode one layer at a time.

## Features

- **Recipes** — Chain [operations][operations], inspect each step, and reuse the recipe.
  In **Saved recipes**, choose **Compare** to see which URL Decode copy treats `+` as a space
  before loading it. For `A+B`, To Hex gives `41 20 42`
  with that setting on and `41 2b 42` with it off.
  With no applied steps, **Preview** lists the saved steps and their enabled states.
- **Security analysis** — Extract IP addresses, domains, and hashes from decoded layers.
- **CTF tools** — Find flags, follow hints, and export a Markdown report.
- **JavaScript SDK** — Run the same recipes in a browser or Node.js.
- **Offline use** — Select **Download DecodeBox** to save the app as a single HTML file.

## Security & Privacy

Analysis runs locally. Before sharing a recipe, remove sensitive arguments such as keys.
Anyone with the link can read them even if you leave out the input.

[Report vulnerabilities privately](SECURITY.md). Download a fresh offline copy after security fixes.

## How to Contribute

[Report a bug][issues], test a fix, or join `#decodebox` on [OWASP Slack][slack].
Before writing code, read the [contribution guide](CONTRIBUTING.md) and wait for a
maintainer to confirm the assignment.

[Development guide](docs/content/guide/development.md) · [Architecture](ARCHITECTURE.md) ·
[Code of Conduct](CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md)

## Project Leader

[Mohammad Hossein Sadeghian](https://github.com/m4sh-wacker)

## License

DecodeBox is licensed under the [Apache License 2.0](LICENSE).

[operations]: https://decodebox.owasp.org/docs/operations/
[issues]: https://github.com/OWASP/DecodeBox/issues/new/choose
[slack]: https://owasp.org/slack/invite
