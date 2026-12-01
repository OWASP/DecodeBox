# Browser integration

## Classic script

The hosted `/api.js` bundle exposes the global `DecodeBox` object. Use it with a classic script tag
and await `DecodeBox.ready` before calling the SDK.

```html
<script src="https://decodebox.owasp.org/api.js"></script>
<script type="module">
  await DecodeBox.ready;
  console.log(await DecodeBox.executeOperation("to-base64", "Hello")); // SGVsbG8=
</script>
```

The extensionless `/api` alias serves the same classic bundle and is used by the existing ZAP
add-on. SDK calls run in the application that loads the script.

## ES module

Import the SDK in an external module or a `<script type="module">` block.

```js
import DecodeBox from "https://decodebox.owasp.org/sdk/decodebox.mjs";

await DecodeBox.ready;
console.log(await DecodeBox.executeOperation("from-base64", "SGVsbG8=")); // Hello
```

For cross-origin module loading, the server must respond with a JavaScript MIME type and allow the
page's origin through CORS. If your site sets a Content Security Policy, permit the SDK's script
origin and load your own initialization code according to that policy. Use HTTPS or localhost for
operations that require Web Crypto.

For reproducible updates or offline use, choose a
[versioned bundle](./node.md#versioned-files-and-checksums) and serve it from your own site.
