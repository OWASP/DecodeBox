# Extensions

DecodeBox extensions let you inspect and transform data in the tool where you found it.
The DecodeBox project publishes the JavaScript SDK. Each integration supplies its own
installation package, interface, and compatibility requirements.

## Available now

The ZAP Add-on adds a workbench to the ZAP desktop. Select text from a request or response,
send it to DecodeBox, and run an operation or recipe locally. For installation and SDK setup,
read the [ZAP Add-on](./zap/index.md) guide. For source code and add-on issues, visit the
official [ZAP Add-on repository][zap-repo].

## Possible future integrations

Burp Suite, Chrome, and Firefox are possible future integrations. None has a released
DecodeBox extension. To use the SDK in your own web page, see
[Browser Integration](../guide/browser.md).

## Built an Extension?

Submit your integration for review through [OWASP DecodeBox Issues][issues]. Include a link
to your project and a brief description of what it does. The DecodeBox team reviews submissions,
and third-party developers continue to maintain their own integrations.

[zap-repo]: https://github.com/m4sh-wacker/DecodeBox-ZAP-Addon/
[issues]: https://github.com/OWASP/DecodeBox/issues
