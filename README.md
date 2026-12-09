# OWASP DecodeBox

[![OWASP Project: Incubator](https://img.shields.io/badge/OWASP_Project-Incubator-blue.svg)](https://owasp.org/projects/)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Live Site](https://img.shields.io/badge/demo-decodebox.owasp.org-orange.svg)](https://decodebox.owasp.org/)
[![Client-side](https://img.shields.io/badge/processing-100%25_local-green.svg)](#security--privacy)

<p align="center">
  <a href="#owasp-decodebox">README</a> ·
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
        <a href="https://github.com/user-attachments/assets/43e5bfe0-0471-483b-82f4-1338fc1866eb">
          <img src=".github/assets/developer-showcase.jpg" width="400"
               alt="Watch the Developer Showcase">
        </a><br>
        <sub>JavaScript SDK · Node.js · OWASP ZAP</sub>
      </td>
      <td align="center" valign="top">
        <a href="https://github.com/user-attachments/assets/4368a144-d0b9-47d5-8ddd-a4c3408090bf">
          <img src=".github/assets/project-showcase.jpg" width="400"
               alt="Watch the Project Showcase">
        </a><br>
        <sub>Discover OWASP DecodeBox and its core capabilities.</sub>
      </td>
    </tr>
  </tbody>
</table>
<!-- markdownlint-enable MD033 -->

OWASP DecodeBox is a browser-based workbench for identifying unknown data and tracing how it was
encoded. Paste text or open a file to explore its layers. Each format suggestion comes with
evidence you can inspect, and the steps that reach a layer can become an editable recipe.

- **Detection.** Follow nested encodings, including encoded fields inside structured data.
  The analysis shows where it found each indicator and what triggered each security finding.
- **Recipes.** Use the operation catalogue to convert formats, decompress data, compute hashes,
  or extract values. Adjust the arguments, reorder steps, and save the recipe for another input.
- **Capture the flag (CTF).** Search decoded layers for flag patterns, review ranked hints for
  the next transformation, and copy the findings into a Markdown report.

## Documentation

- **Developer Portal:** [https://decodebox.owasp.org/docs](https://decodebox.owasp.org/docs)
- **Hosted SDK / API:** [https://decodebox.owasp.org/api](https://decodebox.owasp.org/api)

## Standalone Edition

Select **Download DecodeBox** on the live site, or open the locally built
`dist/decodebox.html`. The file includes the engine, interface, and fonts. Large inputs can
pause the tab because processing runs on the main thread. Download a new copy after security fixes.

## Security & Privacy

Analysis runs in your browser. No application backend receives ordinary analysis input.
Saved recipes use browser storage. Share links include the recipe and its custom arguments
in the URL fragment. Input is excluded by default. If you select **Include the input as well**,
anyone with the link can read it. Report vulnerabilities privately through the
[security policy](SECURITY.md).

## How to Contribute

For decoding errors, include a small, non-sensitive sample, your recipe, and the expected result.
Contributions to operations should include test vectors. Follow the
[OWASP contributing guidelines](https://raw.githubusercontent.com/OWASP/.github/master/CONTRIBUTING.md)
and [Code of Conduct](https://policy.owasp.org/operational/code-of-conduct).

## Project Leader

[Mohammad Hossein Sadeghian](https://github.com/m4sh-wacker)

## License

DecodeBox is licensed under the [Apache License 2.0](LICENSE).
