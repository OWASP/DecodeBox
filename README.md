# OWASP DecodeBox

[![OWASP Project: Incubator](https://img.shields.io/badge/OWASP_Project-Incubator-blue.svg)](https://owasp.org/projects/decodebox)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

DecodeBox helps you work out how a string or file was encoded. Inspect the evidence for each
suggested format, peel back one layer at a time, then save the steps as a recipe you can reuse.
The workbench runs in your browser.

**[Open DecodeBox](https://decodebox.owasp.org/)** · [Developer portal][portal] ·
[Contribute](CONTRIBUTING.md)

## How It Works

**[Run this example in DecodeBox][demo]** or start with an empty recipe, paste
`Ymx1ZQ%3D%3D` into **Input**, and add these two operations.

| Step | Output | What changed |
| --- | --- | --- |
| **URL Decode** | `Ymx1ZQ==` | Each `%3D` becomes an equals sign, revealing the Base64 padding. |
| **From Base64** | `blue` | The decoded bytes spell `blue`. |

If Auto-run is off, select **Run** after adding a step.

Try replacing the input with `Z3JlZW4%3D`. The same recipe now gives you `green`.

## Explore the workbench

- **Identify a format.** Paste text or open a file to see which patterns matched and where.
- **Build a recipe.** Combine operations, change their order, and inspect intermediate results
  with breakpoints. Browse the [operation catalogue][catalogue] or [try one operation][explorer].
- **Investigate a CTF challenge.** Look for flags in decoded layers, follow ranked hints,
  and copy the findings and decode paths into a Markdown report.

<details>
<summary>Watch the workbench and SDK walkthroughs</summary>

[Workbench overview][workbench-video]
· [JavaScript SDK and Node.js][sdk-video]

</details>

## Use DecodeBox offline or in your code

**Offline.** Select **Download DecodeBox** on the live site or open a local build of
`dist/decodebox.html`. It includes the interface, fonts, and engine. Large inputs can pause
the tab because the standalone file runs on the main thread. Download a fresh copy after
security fixes.

**JavaScript.** Follow the [SDK quick start][quickstart] or run the
[same two-step recipe in Node.js](ARCHITECTURE.md#follow-a-recipe).
The [hosted SDK](https://decodebox.owasp.org/api) is a JavaScript file.
Your application runs the operations locally.

## Security & Privacy

Saved recipes stay in browser storage. **Check recipe arguments before sharing a link.**
For example, a key entered as an argument can travel with the recipe even if you leave
**Include the input as well** unchecked. Anyone with the link can read the included data.

[Report a vulnerability privately](SECURITY.md).

## How to Contribute

A small input that reproduces a decoding error makes a useful first contribution.
[See how to report a bug or pick up an issue](CONTRIBUTING.md#before-you-start).
The [architecture guide](ARCHITECTURE.md) shows where to find the code behind a recipe.

[Code of Conduct](CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md)

## Project Leader

[Mohammad Hossein Sadeghian](https://github.com/m4sh-wacker)

## License

DecodeBox is licensed under the [Apache License 2.0](LICENSE).

[demo]: https://decodebox.owasp.org/#s=q1YqU7Iy1FEqVrKKrlbKL1CyUiotytFNSU3OT0lVqtWBiqUV5efqJiUWp5qZKNXG6ihlKlkpReZWGEYFqhq7qBq7KNUCAA
[portal]: https://decodebox.owasp.org/docs/
[catalogue]: https://decodebox.owasp.org/docs/operations/
[explorer]: https://decodebox.owasp.org/docs/operations-explorer/
[quickstart]: https://decodebox.owasp.org/docs/guide/quick-start.html
[workbench-video]: https://github.com/user-attachments/assets/4368a144-d0b9-47d5-8ddd-a4c3408090bf
[sdk-video]: https://github.com/user-attachments/assets/43e5bfe0-0471-483b-82f4-1338fc1866eb
