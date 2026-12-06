# Browser integration

## Classic script

Load the hosted classic bundle before your own script. It exposes `globalThis.DecodeBox`
and works with a plain HTML page.

```html
<script src="https://decodebox.owasp.org/api.js"></script>
<script>
  DecodeBox.ready
    .then(() => DecodeBox.executeOperation("to-base64", "Hello"))
    .then(console.log, console.error); // SGVsbG8=
</script>
```

The [quick start](./quick-start.md) also handles a failed script download.

## ES module

Use a module when your application uses `import`. Put this in an HTML page served over HTTP
on localhost or over HTTPS. The default export is the SDK object.

```html
<script type="module">
  import DecodeBox from "https://decodebox.owasp.org/sdk/decodebox.mjs";

  await DecodeBox.ready;
  console.log(await DecodeBox.executeOperation("from-base64", "SGVsbG8=")); // Hello
</script>
```

## Local development and offline usage

Save a [verified classic bundle](./sdk-distribution.md#verify-an-archive) as `decodebox.js`
next to the quick start's `example.html`. Change only its external script tag to the one below.
Open the file with the network disconnected. It should still display **Hello**.

```html
<script src="./decodebox.js"></script>
```

## Self-hosted integration

Copy the verified bundle into your site's static assets. For example, with `decodebox.mjs` in
`/vendor/`, change the module import URL to `/vendor/decodebox.mjs`. Serve it with a JavaScript
MIME type such as `text/javascript`. If the module and page have different origins, the module
server must also permit the page's origin through CORS. Keep the matching declaration file when
you update the module.

## TypeScript usage

For a browser application built with TypeScript, place `decodebox.mjs` and `decodebox.d.mts`
together in a local `sdk/` directory. A bundler using TypeScript's `Bundler` module resolution
can resolve the import below. The type-only import disappears from the compiled JavaScript.

```ts
import DecodeBox, { type Input } from "./sdk/decodebox.mjs";

export async function encodeBytes(input: Input): Promise<string> {
  await DecodeBox.ready;
  return DecodeBox.executeOperation("to-base64", input);
}
```

## Error handling

An operation can reject even after the bundle is ready. This example uses the classic global
in a module script. An out-of-range radix produces `INVALID_INPUT`. With a module import you
can also handle SDK errors [by class](./node.md#error-handling).

```js
try {
  await DecodeBox.ready;
  console.log(await DecodeBox.executeOperation("to-base", "255", { Radix: 1 }));
} catch (error) {
  console.error(error.code ?? error.name, error.message);
}
```

## Security considerations

Loading a hosted script grants its code access to the page. Use a
[verified milestone](./sdk-distribution.md#verify-an-archive) when you need reproducible bytes.
Allow the chosen script source under your Content Security Policy. If inline scripts are
restricted, move the initialization into an allowed external script.

The SDK processes inputs in the page. Render decoded text with `textContent`, as the quick start
does, so markup in the result stays text. Use HTTPS or localhost for operations that need Web
Crypto and check `DecodeBox.capabilities().cryptography` before offering them.
