# Getting started

The OWASP DecodeBox SDK runs the same encoding, decoding, and analysis operations as the
DecodeBox workbench. It runs in the environment you integrate it into and processes input
locally. The workbench is a separate application for interactive use, and integrating the SDK
does not require it.

## Start here

Follow the [quick start](./quick-start.md) to decode a Base64 string in a browser page. It is the
shortest path from a hosted bundle to a first `executeOperation` call.

Use `DecodeBox.capabilities()` to see the current runtime's limits and available features. The SDK
reports its API version as `apiVersion` and the DecodeBox release version as `engineVersion`.

## Choose your runtime

- [Browser integration](./browser.md) — load the classic script as a global, or import the ES
  module from a page.
- [Node.js integration](./node.md) — import a verified local ES module together with its
  TypeScript declarations.
- [GraalJS integration](./graaljs.md) — run the SDK in a JVM-based GraalJS context with Java host
  access.

Each guide covers loading, error handling, and verification for that environment. Read the guide
that matches the runtime you deploy.

## SDK distribution

[SDK distribution and versioning](./sdk-distribution.md) explains how to choose a hosted alias or
a versioned archive, verify its SHA-256 digest, and read the `apiVersion` and `engineVersion`
values reported by a running build.

## Examples and reference

- [Examples](./examples.md) — recipes, detection, identification, and analysis.
- [SDK API Reference](../sdk-reference/index.md) — public methods, parameters, and return values.
- [Operation Catalogue](../operations/index.md) — operation IDs, arguments, defaults, and aliases.
- [Playgrounds](../playgrounds/index.md) — run operations, detection, and conversions in a
  browser.

## Development

The [development guide](./development.md) covers building DecodeBox from source, running the
portal, and the repository's verification commands. It is only needed when you work on DecodeBox
itself; consuming the SDK does not require a checkout.
