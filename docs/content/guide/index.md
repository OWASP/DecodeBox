# Getting started

The OWASP DecodeBox JavaScript SDK runs the same encoding, decoding, and analysis operations as the
DecodeBox workbench. It runs in your environment and processes input locally.

- Follow the [quick start](./quick-start.md) to decode a Base64 string in your browser.
- Use the [browser integration guide](./browser.md) to load the classic script or import the ES
  module.
- Use the [Node.js integration guide](./node.md) to work with a verified local bundle and TypeScript
  declarations.
- Use the [GraalJS integration guide](./graaljs.md) for Java host access and local SDK use.
- See [SDK distribution and versioning](./sdk-distribution.md) to choose and verify a bundle.
- See [examples](./examples.md) for recipes, format detection, and operation discovery.
- Follow the [development guide](./development.md) to work from a checkout.
- Browse the [SDK reference](../sdk-reference/index.md) and
  [operation catalogue](../operations/index.md).

Use `DecodeBox.capabilities()` to see the current runtime's limits and available features. The SDK
reports its API version as `apiVersion` and the DecodeBox release version as `engineVersion`.
