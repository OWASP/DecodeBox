# Extensions

An extension connects the DecodeBox SDK to another security tool. The ZAP Add-on is the only
released integration.

## ZAP Add-on {#available-now}

The ZAP Add-on runs DecodeBox operations and recipes on selected request or response data inside
ZAP. It loads the classic DecodeBox SDK into ZAP's GraalVM JavaScript engine, so captured values
can be inspected without leaving the tool.

[Documentation](./zap/index.md) · [Repository][zap-repo] · [Releases][zap-releases]

## Possible future integrations

Burp Suite, Chrome, and Firefox are possible future integrations. They are not released, and this
page makes no commitment to a date or a scope for them. To use the SDK in a web page, see
[Browser Integration](../guide/browser.md).

## Built an Extension?

Submit a project link and description through [OWASP DecodeBox Issues][issues]. The DecodeBox team
reviews submissions. Third-party developers maintain their own integrations, and a submission does
not imply OWASP endorsement.

[zap-repo]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/
[zap-releases]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/releases
[issues]: https://github.com/OWASP/DecodeBox/issues
