# OWASP DecodeBox

[![OWASP Project: Incubator](https://img.shields.io/badge/OWASP_Project-Incubator-blue.svg)](https://owasp.org/projects/decodebox)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Live Site](https://img.shields.io/badge/demo-decodebox.owasp.org-orange.svg)](https://decodebox.owasp.org/)
[![Client-side](https://img.shields.io/badge/processing-100%25_local-green.svg)](#security--privacy)

Identify unknown data, decode it layer by layer, and save the steps as a reusable recipe
in your browser.

<p align="center">
  <a href="https://decodebox.owasp.org/docs/">Developer Portal</a> ·
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="CODE_OF_CONDUCT.md">Code of Conduct</a> ·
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

## Key Features

- **Format detection.** Inspect the evidence for a suggested format and explore nested layers
  in text or files.
- **Recipes.** Combine operations to decode, decompress, hash, or extract data. Reorder steps,
  adjust their arguments, and reuse the recipe on another input.
- **CTF analysis.** Look for flags in decoded layers, review ranked hints, and copy a Markdown
  report with recovered flags and their decode paths.

## How It Works

Try a Base64 value whose padding has been URL-encoded.

1. Open [DecodeBox](https://decodebox.owasp.org/) with an empty recipe and paste
   `Ymx1ZQ%3D%3D` into **Input**.
2. Add **URL Decode** to the recipe. Each `%3D` becomes `=`, giving `Ymx1ZQ==`.
3. Add **From Base64**. The output is now `blue`.

If automatic execution is off, run the recipe after each step.

## Documentation & SDK

Browse the [operation catalogue](https://decodebox.owasp.org/docs/operations/) or
[try an operation](https://decodebox.owasp.org/docs/operations-explorer/) in the browser.

The [SDK quick start](https://decodebox.owasp.org/docs/guide/quick-start.html) shows how to
run operations in your own JavaScript application. The [hosted SDK](https://decodebox.owasp.org/api)
at `/api` is a JavaScript file. Your application runs the operations locally.

## Standalone Edition

Select **Download DecodeBox** on the live site, or open the locally built
`dist/decodebox.html`. The file includes the engine, interface, and fonts. Large inputs can
pause the tab because processing runs on the main thread. Download a new copy after security fixes.

## Repository Structure

| Area | Source |
| --- | --- |
| The browser workbench | [Application](src/app/) and [components](src/components/) |
| Operations and recipe execution | [Engine](src/engine/) |
| The JavaScript API | [SDK](src/sdk/) |
| Guides and interactive examples | [Developer portal](docs/) |
| Build and release tooling | [Scripts](scripts/) and [workflows](.github/workflows/) |

The [architecture guide](ARCHITECTURE.md) traces the example above through the engine.

## Security & Privacy

The workbench processes data in your browser and saves recipes in browser storage.
A share link includes the recipe and its custom arguments in the URL fragment. **Check the
arguments for secrets before sharing.** Input is excluded by default. If you select
**Include the input as well**, anyone with the link can read it.

Report vulnerabilities privately through the [security policy](SECURITY.md).

## How to Contribute

You can help by reproducing a decoding error, improving a guide, or adding a test vector.
The [contributing guide](CONTRIBUTING.md) explains how to get started and submit a change.

## Project Leader

[Mohammad Hossein Sadeghian](https://github.com/m4sh-wacker)

## License

DecodeBox is licensed under the [Apache License 2.0](LICENSE).
