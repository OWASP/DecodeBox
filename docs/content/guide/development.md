# Development

These commands are for contributors building DecodeBox from source. To use the published SDK in
an application, start with the [browser](./browser.md) or [Node.js](./node.md) integration guide.

## Set up the checkout

Use Node.js 24 (recommended). Within 22.x, current ESLint dependencies require at least
Node.js 22.13.0 (`package.json` declares `^22.12.0 || >=24.0.0`, though `22.12.0` fails
`npm ci` with `EBADENGINE` due to `engine-strict=true` in `.npmrc`); CI tests Node 22 and 24.
From a checkout of
[OWASP/DecodeBox](https://github.com/OWASP/DecodeBox), install the locked dependencies at the
repository root. Install the portal's separate dependencies when working on documentation.

```sh
npm ci
npm --prefix docs ci
```

## Run the workbench or portal

From the repository root, `npm run dev` starts the workbench. For the portal, run
`npm --prefix docs run dev` and open the printed URL at `/docs/`. The latter builds the SDK
and generates the references before starting Rspress. Restart it after editing SDK code.

## Build and verify the SDK

```sh
npm run build:sdk
npm run check:sdk-dist
```

The build produces classic, ESM, and declaration files plus a SHA-256 manifest in `build/sdk/`.
It also writes the latest aliases into `dist/`. The distribution check compares the aliases to
the staged files and exercises both SDK formats.

## Production build

```sh
npm run build
npm --prefix docs run build:site
npm --prefix docs run typecheck
npm run preview
```

The root build creates the application, standalone edition, and SDK. The portal build generates
the SDK and operation reference from that SDK, renders `dist/docs/`, and checks the output.
To run `npm --prefix docs run typecheck` independently on a clean checkout, generate the SDK
(`npm run build:sdk`) and portal artifacts (`npm --prefix docs run generate`) first—or run
`npm run build` and `npm --prefix docs run build:site` beforehand.
Edit guide sources in `docs/content/guide/`. For a reference correction, edit the SDK source
or the generator that supplies the page. Open `/docs/` on the preview server.

## Browser verification

With Google Chrome installed and the preview running, use the preview server's origin.
For the Rspress dev server, pass its origin and append `--local-dev`.

```sh
node docs/scripts/check-browser.mjs http://127.0.0.1:4173/
```

## Contributing

Run `npm run lint`, `npm run typecheck`, and `npm test -- --run` for changes to application
or SDK code. When reporting a decoding error, include a small non-sensitive sample, the recipe,
and expected output. Include test vectors with operation changes. See the project's
[contribution guidelines](https://github.com/OWASP/DecodeBox#how-to-contribute).
