# OWASP DecodeBox

[![OWASP Incubator](https://img.shields.io/badge/OWASP-Incubator-blue.svg)](https://owasp.org/projects/decodebox)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/demo-decodebox.owasp.org-orange.svg)](https://decodebox.owasp.org/)
[![Client-side](https://img.shields.io/badge/processing-local-green.svg)](#security--privacy)

OWASP DecodeBox is an open-source security workbench for identifying, encoding, and decoding
data in your browser. Open a file or paste text, inspect each layer, and save the steps as a
reusable recipe.

**[Launch DecodeBox](https://decodebox.owasp.org/)** ·
[Documentation](https://decodebox.owasp.org/docs/) ·
[Contributing](CONTRIBUTING.md)

<!-- markdownlint-disable MD033 -->
<table>
  <thead>
    <tr>
      <th width="50%">DecodeBox Workbench</th>
      <th width="50%">JavaScript SDK</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center">
      <video controls width="400"
      src="https://github.com/user-attachments/assets/4368a144-d0b9-47d5-8ddd-a4c3408090bf"></video>
      </td>
      <td align="center">
      <video controls width="400"
      src="https://github.com/user-attachments/assets/43e5bfe0-0471-483b-82f4-1338fc1866eb"></video>
      </td>
    </tr>
  </tbody>
</table>
<!-- markdownlint-enable MD033 -->

## Features

- **Format detection** — See which patterns match your data and why.
- **Recipes** — Combine operations, inspect intermediate results, and reuse the sequence.
- **Security analysis** — Extract indicators such as IP addresses, domains, and hashes.
- **CTF tools** — Find flags in decoded layers and export findings as Markdown.
- **JavaScript SDK** — Run the same operations in a browser or Node.js.
- **Offline use** — Select **Download DecodeBox** to save the app as a standalone HTML file.

## Documentation

Visit the [Developer Portal](https://decodebox.owasp.org/docs/) for integration guides,
the SDK reference, and interactive examples.

## Security & Privacy

Analysis runs locally in your browser. Shared links include recipe arguments even when
you omit the input. Remove sensitive values before sharing a recipe.
If you use the offline edition, download a fresh copy after security fixes.

[Report a vulnerability privately](SECURITY.md).

## Contributing

Read the [contribution guide](CONTRIBUTING.md) or join `#decodebox` on
[OWASP Slack](https://owasp.org/slack/invite).

[Architecture](ARCHITECTURE.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md)

## Project Leader

[Mohammad Hossein Sadeghian](https://github.com/m4sh-wacker)

## License

[Apache License 2.0](LICENSE)
