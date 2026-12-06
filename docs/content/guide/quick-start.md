# Quick start

The DecodeBox SDK lets JavaScript applications run workbench operations, recipes, and format
detection on local data. Try one operation in a browser before choosing an integration.

Save the following as `example.html` and open it while online. The script loads the hosted
classic SDK into `globalThis.DecodeBox`. The page should display **Hello**.

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8">
  <title>Decode a Base64 string</title>
  <output id="result">Loading…</output>
  <script src="https://decodebox.owasp.org/api.js"></script>
  <script type="module">
    const result = document.querySelector("#result");
    try {
      const sdk = globalThis.DecodeBox;
      if (!sdk) throw new Error("The DecodeBox SDK could not be loaded.");
      await sdk.ready;
      result.textContent = await sdk.executeOperation("from-base64", "SGVsbG8=");
    } catch (error) {
      result.textContent = error.message;
    }
  </script>
</html>
```

`DecodeBox.ready` resolves when the SDK is ready for calls. `executeOperation` takes the
operation ID first and the input second. It resolves to the output string. To try the error
path, change `from-base64` to an unknown ID and reload the page.

Use the [Operation Catalogue](../operations/index.md) to find IDs and arguments. The
[SDK API Reference](../sdk-reference/index.md) lists methods, parameters, and return types.
For a local bundle or an ES module, see [Browser integration](./browser.md).
