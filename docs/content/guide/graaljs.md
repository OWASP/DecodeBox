# GraalJS Integration {#graaljs-and-zap-integration}

## GraalJS

Use a JVM-based GraalJS context with Java interoperability and support for ES2022. When
`Java.type` is available, the SDK selects its Java runtime provider. The host must allow the
required class lookups, constructors, and methods. The provider uses Java security and JCA,
Base64, time, byte arrays, streams, and compression services. Check the selected runtime when
starting an integration so a missing host capability is visible.

Save a [verified classic bundle](./sdk-distribution.md#verify-an-archive) as `decodebox.js`
in the current directory. This example uses the GraalJS shell's local `load` and `print`
functions. Save it as `digest.js` and run `js digest.js` with the JVM-based GraalJS launcher.
The project's CI tests the Java provider on GraalJS Community JVM 25.0.1.

```js
load("decodebox.js");
if (DecodeBox.capabilities().runtime !== "graaljs-java") {
  throw new Error("The Java runtime provider is required.");
}
DecodeBox.ready
  .then(() => DecodeBox.executeOperation("sha-256", "abc"))
  .then(print);
```

The digest of `abc` is

```text
ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
```

## Embedding in a Java application

An embedding host can evaluate the verified bundle and application script in the same context.
Using `load` requires access to the local file. Restrict Java and file access to the trusted
scripts that need it. Keep the context alive until the promise settles and observe rejections
in the calling application.

Promises run at the owning context's microtask checkpoints. Synchronous Java operations and
delays occupy that thread. The provider checks its deadline after the work returns. Enforce
any hard execution deadline in the host.

The Java adapter keeps keys in the provider instance that created them. Only extractable keys can
be exported. JWK conversion supports two-prime RSA private keys with complete CRT fields and
P-256, P-384, or P-521 EC keys. For RSA, choose the matching hash in the JWK to PEM operation.

## Tool integrations {#zap}

For ZAP installation, SDK trust settings, and a Script Console example, see the
[ZAP Add-on guide](../extensions/zap/index.md).
