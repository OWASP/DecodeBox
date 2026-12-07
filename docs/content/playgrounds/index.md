# Playgrounds

Each playground runs real DecodeBox SDK operations in your browser. Input is processed locally in
the page; nothing is sent to a remote service.

## Choose a playground

| If you have | Start with |
| --- | --- |
| An operation you already know | [Operations Explorer](../operations-explorer/index.mdx) |
| Input in an unknown format | [Format Detection Lab](../detection/index.mdx) |
| Data to convert between known formats | [Encoding & Decoding Lab](../encoding-decoding/index.mdx) |

## Operations Explorer

Use the Explorer when the operation is already known. Search by name, ID, alias, or description,
configure the arguments, run the operation, and read the output. The
[Operation Catalogue](../operations/index.md) lists the same operations as a read-only reference.

## Format Detection Lab

Use the Lab when the input format is unknown. Detection returns candidates with previews, evidence,
and confidence scores. Confidence ranks the candidates; it is not a mathematical guarantee that a
candidate is correct or that decoding it will succeed.

## Encoding & Decoding Lab

Use the Lab when converting between known formats. Choose the format and direction, configure the
relevant arguments, and transform text or a supported local file. **Swap** appears after a
successful run when the lab has a matching inverse.

## Limits and caveats

- Operations Explorer and Encoding & Decoding Lab allow you to select a local file and pass its
  bytes to the SDK. Whether the file contents are suitable depends on the selected operation.
- Not every encoding operation has an inverse, so **Swap** is not always available.
- Each playground shows a JavaScript example of the SDK call it makes. If you copy an example that
  uses a file or long text, update its selector to read from the file input or text area on your
  page.

## Suggested workflow

1. Follow the [quick start](../guide/quick-start.md) to load the SDK and run a first operation.
2. Explore a known operation in the [Operations Explorer](../operations-explorer/index.mdx).
3. Compare candidates in the [Format Detection Lab](../detection/index.mdx).
4. Experiment with supported reversible transformations in the
   [Encoding & Decoding Lab](../encoding-decoding/index.mdx).
5. Consult the [SDK API Reference](../sdk-reference/index.md) before integrating the same
   functionality.
