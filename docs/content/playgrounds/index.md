# Playgrounds

Each playground runs the DecodeBox SDK in your browser. Choose one based on what you know
about your input.

- [Operations Explorer](../operations-explorer/index.mdx) — Run a specific operation by name
  and set its arguments. For example, choose **From Base64** to decode a known Base64 string.
- [Format Detection Lab](../detection/index.mdx) — Paste text in an unknown format to see
  candidate formats, confidence scores, and the evidence behind each suggestion.
- [Encoding & Decoding Lab](../encoding-decoding/index.mdx) — Choose a format and transform
  text or a local file. When the lab offers an inverse, **Swap** prepares the reverse conversion.

If you start with detection, compare the candidates, then copy your original input into the
Explorer to run the decoder you chose. Each playground provides a JavaScript example of its
SDK call. Use the [Quick Start](../guide/quick-start.md) to load the SDK in your own page.
If you copy an example that uses a file or long text, update its selector to read from the
file input or text area on your page.
