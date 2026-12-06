# DecodeBox Developer Portal

The portal uses Rspress and is published under
[decodebox.owasp.org/docs/](https://decodebox.owasp.org/docs/).

## Local development

Follow the [development guide](./content/guide/development.md#set-up-the-checkout) to install
the locked dependencies and run the workbench or portal.

## Production build

See [production build](./content/guide/development.md#production-build) to generate and check
the complete site.

## Browser verification

See [browser verification](./content/guide/development.md#browser-verification) for the
Chrome smoke check against preview or the local dev server.

## Dependency audit

CI audits this package independently and blocks high and critical findings.
Two moderate advisories ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)
and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4))
affect `minimatch` and are also reported against TypeDoc and its Markdown plugin.
TypeDoc only matches trusted repository paths during reference generation.
Patched minimatch 11 releases lack `matchOne`, which TypeDoc 0.28.20 uses to
discover declarations. Recheck compatibility when updating TypeDoc.
