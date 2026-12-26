# Changelog

All notable changes to OWASP DecodeBox are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/).

## [0.5.0](https://github.com/OWASP/DecodeBox/compare/v0.4.0...v0.5.0) (2026-12-26)

### Added

- **analysis:** report Nano (XNO) addresses as wallet indicators ([`e737701`](https://github.com/OWASP/DecodeBox/commit/e7377018796c1ddc5525ae44cee0c201d5503123), [#176](https://github.com/OWASP/DecodeBox/pull/176))
- **cli:** add standalone npm package with verified SDK ([`b3b09c7`](https://github.com/OWASP/DecodeBox/commit/b3b09c787ca5413647009dfb7fa53f6a9dde29eb), [#160](https://github.com/OWASP/DecodeBox/pull/160))
- **cli:** analyse files and stdin with a versioned JSON report ([`06082a5`](https://github.com/OWASP/DecodeBox/commit/06082a5ff99a1552c19346c5737e484f7772ceb2), [#183](https://github.com/OWASP/DecodeBox/pull/183))
- **cli:** analyse files and stdin with a versioned JSON report ([`0d7a3a0`](https://github.com/OWASP/DecodeBox/commit/0d7a3a01e0b4b2926a08fbfb80b9a3568b158823)), closes [#150](https://github.com/OWASP/DecodeBox/issues/150)

### Changed

- **encodings:** convert Base58 by splitting the number in halves ([`bd9d2ff`](https://github.com/OWASP/DecodeBox/commit/bd9d2ffbfdd98468e18e7d11afd3e7de68927962), [#181](https://github.com/OWASP/DecodeBox/pull/181))

### Fixed

- allow line-wrapped delimited hex in detection ([`c993d0b`](https://github.com/OWASP/DecodeBox/commit/c993d0b2d2c3a2ebb254c3cf98e6469ffb6ee67e), [#172](https://github.com/OWASP/DecodeBox/pull/172))
- allow whitespace-grouped hex and reject mixed separators ([`7f87048`](https://github.com/OWASP/DecodeBox/commit/7f87048f69a5e4ccf6e5eaf22d8c452dbad71c11))
- **cli:** preserve stream error codes and count indicator kinds safely ([`0b2747c`](https://github.com/OWASP/DecodeBox/commit/0b2747c9726b26e7148d54746f507e4026a88fbc))
- **cli:** update SDK pin to 0.4.0 and harden loader ([`5317f75`](https://github.com/OWASP/DecodeBox/commit/5317f759851b1d62d804ff812e362af8b52aae0c))
- colon-delimited hex input ([`e2c185c`](https://github.com/OWASP/DecodeBox/commit/e2c185ceaca33a66c81e5d3dccedfbf2ece60f01))
- **docs:** override parse5 in unhead to patched 8.1.1 ([`736a6de`](https://github.com/OWASP/DecodeBox/commit/736a6de57d2732298292e056a73f5a3bb6f29dc6), [#178](https://github.com/OWASP/DecodeBox/pull/178))
- escape backslashes before pipes in indicator values ([`ce53a88`](https://github.com/OWASP/DecodeBox/commit/ce53a88d16f6391fbf874bcfe6d8b0ddb56e77c7), [#169](https://github.com/OWASP/DecodeBox/pull/169))
- flag truncated analysis scans ([`1b5e02a`](https://github.com/OWASP/DecodeBox/commit/1b5e02aa59af14e8c499423395688a46fd75b26a), [#188](https://github.com/OWASP/DecodeBox/pull/188))
- flag truncated analysis when indicator/finding scans hit limits ([`d5cfce0`](https://github.com/OWASP/DecodeBox/commit/d5cfce07cadc2166b43e01bc696e759f80ef8bae))
- focus the Operations input on render without polling the document ([`db22a17`](https://github.com/OWASP/DecodeBox/commit/db22a177e5fee02da9613e87f4072825e6277d42), [#190](https://github.com/OWASP/DecodeBox/pull/190))
- leave layer search on mobile and request focus in Operations ([`d8b365d`](https://github.com/OWASP/DecodeBox/commit/d8b365d85d6228d276cf9326f5a4d5a01e0d716f))
- move hex delimiter validation to from-hex detection.test ([`f268741`](https://github.com/OWASP/DecodeBox/commit/f268741d0f3579000088be5df9a91f3f12873489))
- open operations pane on navbar search click ([`39cc4ed`](https://github.com/OWASP/DecodeBox/commit/39cc4edd2f1e288d992bae7745b3de06964a1b60))
- preserve backslashes before pipes in indicator tables ([`f2aae93`](https://github.com/OWASP/DecodeBox/commit/f2aae93eb6a8e4357575a7dfc28cb73b3cc55dae))
- preserve backslashes in indicator code spans ([`357e76d`](https://github.com/OWASP/DecodeBox/commit/357e76de3dd71807631df2f2b86cc6d87fda73b4))
- **sdk:** reject custom null-prototype-chain objects in record() ([`432eb30`](https://github.com/OWASP/DecodeBox/commit/432eb301386580de68df393face3b1897b52266d), [#184](https://github.com/OWASP/DecodeBox/pull/184))
- **sdk:** reject detached buffers, ignore shadowed length, and accept cross-realm plain objects ([`7512422`](https://github.com/OWASP/DecodeBox/commit/7512422bbc1efe85eeb252ebf3f6ee73c0d9cbf7))
- **sdk:** verify cross-realm Object prototype without reading toStringTag ([`a70f4fa`](https://github.com/OWASP/DecodeBox/commit/a70f4fa296fec953095e621afcf0da531da012ee))
- slice indicator value before escaping pipes ([`6cbe3ea`](https://github.com/OWASP/DecodeBox/commit/6cbe3eaf0415e9c46b95bf0561ac3a22a6776c3d))
- **test:** isolate Vite caches and serialize browser regressions ([#186](https://github.com/OWASP/DecodeBox/pull/186)) ([`85056e5`](https://github.com/OWASP/DecodeBox/commit/85056e59f420034ca5589d2b6c4bd77fc92d509b))
- **ui:** allow clearing numeric argument inputs without snapping to zero ([`cadf55c`](https://github.com/OWASP/DecodeBox/commit/cadf55c892a7f5b28875512618370d7fc1ac5371), [#170](https://github.com/OWASP/DecodeBox/pull/170))
- **ui:** enter editing mode only on input change in NumberArgInput ([`6d9aece`](https://github.com/OWASP/DecodeBox/commit/6d9aece5326b5cdd42696cc4d3b22aef63c01c8c))
- **ui:** simplify NumberArgInput blur handler to preserve external updates ([`783385f`](https://github.com/OWASP/DecodeBox/commit/783385fa6a7239a7adce035eff90987b63e6fb2e))
- use codeSpan for indicator values in Markdown report ([`bf5c7d3`](https://github.com/OWASP/DecodeBox/commit/bf5c7d39ccfbd15f98f419b1b6903cc5070ff996))

### SDK Distribution

- SDK archive for version `0.5.0` is available in the [SDK v1 directory](https://github.com/OWASP/DecodeBox/tree/gh-pages/sdk/v1).

## [0.4.0](https://github.com/OWASP/DecodeBox/compare/v0.3.5...v0.4.0) (2026-12-21)

### Added

- add a text/JSON view for editing the recipe ([`9c758eb`](https://github.com/OWASP/DecodeBox/commit/9c758ebaa21a8135df648e11ece148a0c877e1ec), [#117](https://github.com/OWASP/DecodeBox/pull/117))
- add documentation access and mobile header navigation ([`5adaa7e`](https://github.com/OWASP/DecodeBox/commit/5adaa7e8e32fc921685d7d630da4b843ef898e7f), [#72](https://github.com/OWASP/DecodeBox/pull/72))
- add recipe editor messages for blank input and inherited settings ([`c88a8d5`](https://github.com/OWASP/DecodeBox/commit/c88a8d5c88151bd882d8c713160eef6c98fd7f15))
- improve documentation access, mobile UX, and security ([`c0038d6`](https://github.com/OWASP/DecodeBox/commit/c0038d66e0b07f4f8ca352f68637325399845f90))
- rename recipe tab to recipe.json and test keyboard and RTL ([`30eec69`](https://github.com/OWASP/DecodeBox/commit/30eec69d1d0863f9db878eb9d8edc5ec239283bb))
- warn when a shared recipe skips unsupported steps ([`1bdac0b`](https://github.com/OWASP/DecodeBox/commit/1bdac0b343e3e355651458d05f1de7c5ca9b30b9), [#111](https://github.com/OWASP/DecodeBox/pull/111))

### Changed

- **analysis:** update shared spine metadata ([`c05d704`](https://github.com/OWASP/DecodeBox/commit/c05d704f365b1159c1a3857c899b664d7d1111f2), [#84](https://github.com/OWASP/DecodeBox/pull/84))
- **ci:** consolidate and optimize CI/CD architecture ([`54354b1`](https://github.com/OWASP/DecodeBox/commit/54354b14ded67a87516bef36318de87b51bcfcc1), [#93](https://github.com/OWASP/DecodeBox/pull/93))
- **core:** cache prepared alphabet decoders ([`668359e`](https://github.com/OWASP/DecodeBox/commit/668359e36506f01d2abccdb409052aa053769ef9), [#75](https://github.com/OWASP/DecodeBox/pull/75))
- **encodings:** convert Base62 by splitting the number in halves ([`a7cf1c6`](https://github.com/OWASP/DecodeBox/commit/a7cf1c6b80bd7d062b367cc2a313a45fc4adc3a8), [#123](https://github.com/OWASP/DecodeBox/pull/123))
- optimize embedded candidate overlap checks ([`3a0c058`](https://github.com/OWASP/DecodeBox/commit/3a0c0585c93a48c74273654454810393f101f6ad))

### Fixed

- address review feedback on the recipe JSON editor ([`e09323e`](https://github.com/OWASP/DecodeBox/commit/e09323e50d86d6fc5ae0c6810ae18e18971a5bf4))
- **analysis:** avoid work after node budget exhaustion ([`5a8530e`](https://github.com/OWASP/DecodeBox/commit/5a8530efc54332f9b4b885eab6b2233f56ec5eb2))
- **analysis:** avoid work beyond analysis limits ([`9c0986c`](https://github.com/OWASP/DecodeBox/commit/9c0986c55f0fbd3ff20854ab1916011fba8c72d9))
- **analysis:** propagate decoding truncation ([`815f692`](https://github.com/OWASP/DecodeBox/commit/815f6927660bec4ff2ab55ad1d7f74cb1e51de73))
- **analysis:** propagate truncation through exploration ([`4b061a6`](https://github.com/OWASP/DecodeBox/commit/4b061a6f67e6a6dcb8ac7a54edae46b4d1b9c18d))
- **analysis:** stop both embedded passes on the first cancellation request ([`63872cd`](https://github.com/OWASP/DecodeBox/commit/63872cd2f2d59679af3f55600b8994928185bdd7), [#100](https://github.com/OWASP/DecodeBox/pull/100))
- clear skipped-step warning when the recipe is replaced ([`c28a929`](https://github.com/OWASP/DecodeBox/commit/c28a929aacb0daa6ed79c1fa26fc3e736fa68797))
- count characters outside the BMP as one in Levenshtein Distance ([`bfd9cee`](https://github.com/OWASP/DecodeBox/commit/bfd9cee7fffdebad9e0850c807fa3901e0a7c89a), [#118](https://github.com/OWASP/DecodeBox/pull/118))
- **datetime:** keep the milliseconds when converting Windows FILETIME ([`ec49236`](https://github.com/OWASP/DecodeBox/commit/ec49236faac2c05c22ee8aa64f8131b29bd046a9), [#86](https://github.com/OWASP/DecodeBox/pull/86))
- **datetime:** measure scientific notation timestamps by value ([`6e23e3d`](https://github.com/OWASP/DecodeBox/commit/6e23e3d031b11599e46d6dcf962731aa6675beb6), [#85](https://github.com/OWASP/DecodeBox/pull/85))
- **datetime:** read Unix seconds with a fractional part as seconds ([`912a0ad`](https://github.com/OWASP/DecodeBox/commit/912a0ad0c2fbf39934ec72e469501c6e89dac9da))
- **detection:** ensure fair embedded candidate processing ([`ca27bc6`](https://github.com/OWASP/DecodeBox/commit/ca27bc6a14c06e2d33e756dbcaef7efe997a1cd0))
- **detection:** separate embedded candidate budgets ([`de77028`](https://github.com/OWASP/DecodeBox/commit/de77028893ea09c41b7317cfd51bea1a75b2422e))
- **docs:** exclude a pending milestone SDK archive from the link check ([`6bdc5b0`](https://github.com/OWASP/DecodeBox/commit/6bdc5b061af4c3447ce55fed51cbe463f9016aef), [#77](https://github.com/OWASP/DecodeBox/pull/77))
- **docs:** restore landing snippet controls and polish portal ([`f2e42f7`](https://github.com/OWASP/DecodeBox/commit/f2e42f73b6c15ef30ab60ac0076fdc960faee575), [#154](https://github.com/OWASP/DecodeBox/pull/154))
- **encoding:** support four-byte GB18030 sequences ([`fb5bb55`](https://github.com/OWASP/DecodeBox/commit/fb5bb551f816f221c35f55401c17828c7a99375e), [#149](https://github.com/OWASP/DecodeBox/pull/149))
- **encodings:** validate complete From Charcode tokens ([`d875dae`](https://github.com/OWASP/DecodeBox/commit/d875daee37ae9599c380ace49e2be1c4fd5530e2), [#124](https://github.com/OWASP/DecodeBox/pull/124))
- **engine:** preserve SDK text across edits and mixed Data URI branches ([`a5ddfae`](https://github.com/OWASP/DecodeBox/commit/a5ddfae310bdbfea6067968ab1da471b281a57cb), [#148](https://github.com/OWASP/DecodeBox/pull/148))
- **files:** preserve percent-encoded bytes in From Data URI ([`e75c751`](https://github.com/OWASP/DecodeBox/commit/e75c75109a69e43e00e16037c8901937350435b7))
- **files:** preserve SDK text and binary input semantics in From Data URI ([`85b7d23`](https://github.com/OWASP/DecodeBox/commit/85b7d235df580c4efb2a402891dc1a4baacbe912))
- **flow:** clear ignored subsection failure state ([`bea3c7d`](https://github.com/OWASP/DecodeBox/commit/bea3c7d26a4263aff166692503811654a2718cde), [#90](https://github.com/OWASP/DecodeBox/pull/90))
- **flow:** decode Fork delimiters in one pass ([`acbc726`](https://github.com/OWASP/DecodeBox/commit/acbc726c51707e9fc79f30a558c4f5f055f23d3b), [#95](https://github.com/OWASP/DecodeBox/pull/95))
- **flow:** fail Fork and Subsection past 2000 pieces instead of dropping them ([`815f762`](https://github.com/OWASP/DecodeBox/commit/815f7623f6e91a3e05361a167b2ee496269eea12), [#116](https://github.com/OWASP/DecodeBox/pull/116))
- **flow:** ignore disabled jump labels ([`5cd0d5a`](https://github.com/OWASP/DecodeBox/commit/5cd0d5a25fab66f982cda812dfd840e303ba9fc7), [#96](https://github.com/OWASP/DecodeBox/pull/96))
- **hooks:** mark output stale when a waiting auto-run is cancelled ([`c15b7f6`](https://github.com/OWASP/DecodeBox/commit/c15b7f63499b0a55ebda3f64e8587a209c8c4fee), [#143](https://github.com/OWASP/DecodeBox/pull/143))
- include recovered flags and decoding paths in Markdown report ([`2a1148e`](https://github.com/OWASP/DecodeBox/commit/2a1148e206c28bde9a415b1dfae05073b09bb282), [#128](https://github.com/OWASP/DecodeBox/pull/128))
- **inspect:** preserve decoding terminus metadata ([`42182de`](https://github.com/OWASP/DecodeBox/commit/42182de70f20e3eb0c7e5dc49d4c45aab19727af))
- **layout:** ignore unrelated pointers during active Splitter drag ([`b77d5ec`](https://github.com/OWASP/DecodeBox/commit/b77d5ec3fc7fd97d7048460a0355d9d1cdb83b8a), [#155](https://github.com/OWASP/DecodeBox/pull/155))
- **layout:** respect RTL direction in Splitter keyboard resizing and clean up pointercancel ([`d64dc70`](https://github.com/OWASP/DecodeBox/commit/d64dc70c7f185209a4fa5581bc2e9d8f58475f42))
- **mobile:** ensure reliable hamburger menu dismissal across browsers ([`2c4f12f`](https://github.com/OWASP/DecodeBox/commit/2c4f12f59e3da720ec9955f20e8af8f807467d90), [#92](https://github.com/OWASP/DecodeBox/pull/92))
- **mobile:** fix hamburger menu dismissal in WebKit ([`a10581b`](https://github.com/OWASP/DecodeBox/commit/a10581bc41677af1c7bc40aa3eb325af573cf871))
- **network:** keep every value of a repeated query name in parse-uri JSON ([`35194f6`](https://github.com/OWASP/DecodeBox/commit/35194f68af976232efc27de430049f33282958e7), [#82](https://github.com/OWASP/DecodeBox/pull/82))
- **network:** preserve IPv6 after bracketed labels and leading double colons ([`3c04a37`](https://github.com/OWASP/DecodeBox/commit/3c04a37e8ecfec483a603b8c58298826f58c0204), [#137](https://github.com/OWASP/DecodeBox/pull/137))
- **network:** preserve IPv6 log boundaries and avoid throwing during extraction ([`42a3322`](https://github.com/OWASP/DecodeBox/commit/42a332232a07961909e6a153ef59126031459bf5))
- **network:** read octal and hex octets in a dotted IPv4 address ([`8f4e3a0`](https://github.com/OWASP/DecodeBox/commit/8f4e3a061c6ff60c2247e67fc0b830ea57987b97), [#79](https://github.com/OWASP/DecodeBox/pull/79))
- **network:** read shorthand IPv4 addresses like 127.1 ([`0beb12d`](https://github.com/OWASP/DecodeBox/commit/0beb12d58524a65643d4b4e5abc3dec37a48831b), [#83](https://github.com/OWASP/DecodeBox/pull/83))
- **network:** refuse leading-zero octets in a CIDR block ([`a4cddab`](https://github.com/OWASP/DecodeBox/commit/a4cddab11e852df3b133818cc8b02a6ea9120124), [#80](https://github.com/OWASP/DecodeBox/pull/80))
- **network:** restrict attached IPv6 labels to known log fields ([`f50706d`](https://github.com/OWASP/DecodeBox/commit/f50706d10adde7dd26aa01bc8ae8c98e4d1a91c0))
- **network:** validate complete IPv6 addresses during extraction and detection ([`23d19a6`](https://github.com/OWASP/DecodeBox/commit/23d19a60a1dcf736d5493d356da7a98464c25d7d))
- preserve conflicting JSON drafts and display setting warnings ([`0816dfa`](https://github.com/OWASP/DecodeBox/commit/0816dfac50fbf92441d23e0616d46762cb62267b))
- preserve exact backticks and backslashes in flag Markdown output ([`cf09288`](https://github.com/OWASP/DecodeBox/commit/cf092883dde277a03a241b6d78ecb607a5aaa698))
- preserve original output bytes in Hexdump ([`133728d`](https://github.com/OWASP/DecodeBox/commit/133728dc2b37d062043d6aec16ace9505ac4d9ec), [#114](https://github.com/OWASP/DecodeBox/pull/114))
- preserve SDK directory pinning on macOS ([`8c7c8f8`](https://github.com/OWASP/DecodeBox/commit/8c7c8f8036e21f09db9ebc06c4763c1919b93ca4), [#115](https://github.com/OWASP/DecodeBox/pull/115))
- preserve SDK directory pinning on macOS and cover it in CI ([`efa5b50`](https://github.com/OWASP/DecodeBox/commit/efa5b50215b8a5900324028ac24ba5b334895dc5))
- prevent embedded candidate starvation ([`7826e76`](https://github.com/OWASP/DecodeBox/commit/7826e76e182e0cc975b16689f310bfbde59cfede))
- prevent embedded detection candidate starvation ([`a6828ef`](https://github.com/OWASP/DecodeBox/commit/a6828ef713d48ca0f1bc8305694ca265b54d7568))
- reject blank recipe drafts and preserve unchanged unsupported settings ([`03f3944`](https://github.com/OWASP/DecodeBox/commit/03f39440fbb35a1468200ff4bbfe272095335209))
- **release:** point notes at the SDK v1 directory ([`f04ca2e`](https://github.com/OWASP/DecodeBox/commit/f04ca2e8ad6ff4181f4a88e7b3fe5002afc6b104))
- restore mobile menu trigger focus on Shift+Tab ([`3cec283`](https://github.com/OWASP/DecodeBox/commit/3cec2830580c3941f6d4569fd4c84ae624155f98))
- **sdk:** accept cross-realm binary inputs ([`d9a84aa`](https://github.com/OWASP/DecodeBox/commit/d9a84aa75f160ab82178b491f250a789b8a07829), [#145](https://github.com/OWASP/DecodeBox/pull/145))
- **sdk:** export public result types ([`776f388`](https://github.com/OWASP/DecodeBox/commit/776f38879f2fba322c00d33a4366cdb80bcd5b79), [#121](https://github.com/OWASP/DecodeBox/pull/121))
- **sdk:** handle missing Windows device IDs during SDK builds ([`b90013c`](https://github.com/OWASP/DecodeBox/commit/b90013c1830d4458eeb45e6d741093be6558c05d), [#141](https://github.com/OWASP/DecodeBox/pull/141))
- **share:** reject payloads too large to open ([`fc5f403`](https://github.com/OWASP/DecodeBox/commit/fc5f40399d4eeb608cbb0768553a45609cdd0810), [#97](https://github.com/OWASP/DecodeBox/pull/97))
- **store:** drop runs that outlive their input ([`e1c20c2`](https://github.com/OWASP/DecodeBox/commit/e1c20c27d735089b69ee98025c8159a7293bd5ff))
- **store:** keep refreshed results current when cancelling Auto-run ([`0a4b76b`](https://github.com/OWASP/DecodeBox/commit/0a4b76be240aaea0bbb7f24f736c4832916d8d90))
- **ui:** clean up ShareDialog copy timer and guard unmount ([`6c11e8d`](https://github.com/OWASP/DecodeBox/commit/6c11e8d20935d780cc999307c281551b76db3372), [#159](https://github.com/OWASP/DecodeBox/pull/159))
- **ui:** expire ShareDialog feedback when a retry stalls or fails ([`001ddcd`](https://github.com/OWASP/DecodeBox/commit/001ddcdc4851a40e4c96e63d8d1bca3b37b6d4a5))
- **ui:** guard out-of-order ShareDialog copies and wait for URL readiness in tests ([`d8061f1`](https://github.com/OWASP/DecodeBox/commit/d8061f1a462084017eab4fd4692556a69f1aa817))
- **ui:** keep status details visible on narrow screens ([`0c6011f`](https://github.com/OWASP/DecodeBox/commit/0c6011f2d175ef05fb76892f43ac47a9a8c1c0e6), [#166](https://github.com/OWASP/DecodeBox/pull/166))
- **ui:** scroll the status bar horizontally on narrow screens ([`eaac23a`](https://github.com/OWASP/DecodeBox/commit/eaac23a3643eeedefd8788c1b96a842d651df780))
- **ui:** show one clear button in Operations and layer search ([#165](https://github.com/OWASP/DecodeBox/pull/165)) ([`ace0822`](https://github.com/OWASP/DecodeBox/commit/ace082255a0d858340b4c0170a3629158c33c490))
- **utils:** decode single-digit octal escapes ([`2c8a5d1`](https://github.com/OWASP/DecodeBox/commit/2c8a5d16ee33a79eda5c3db5d71db13fee585415), [#106](https://github.com/OWASP/DecodeBox/pull/106))
- **utils:** keep blank lines and indentation when removing line numbers ([`8d93974`](https://github.com/OWASP/DecodeBox/commit/8d939745efe0009046a34b08101d8fdfe4438fcc), [#130](https://github.com/OWASP/DecodeBox/pull/130))
- **utils:** keep the UTF-8 BOM ahead of line numbers ([`ebe6b17`](https://github.com/OWASP/DecodeBox/commit/ebe6b179092a6adac822ffcda641bd3ffe5edd7a))
- **utils:** preserve mixed line endings and numeric content when numbering lines ([`4700c14`](https://github.com/OWASP/DecodeBox/commit/4700c144ec75b773888b104a3ae82f5f13f29c9b))
- **utils:** preserve the UTF-8 BOM when removing line numbers ([`1480b97`](https://github.com/OWASP/DecodeBox/commit/1480b9734f01ce96628a8355924891a624476b8d))
- **utils:** read UTF-8 when removing line numbers ([`881dc2b`](https://github.com/OWASP/DecodeBox/commit/881dc2bdcc0b6bfd920361ea4f2ff2d80ce9ce6c))
- **utils:** wrap lines by Unicode code point ([`52964c4`](https://github.com/OWASP/DecodeBox/commit/52964c483958df295fde14b1367335abfe8461aa), [#129](https://github.com/OWASP/DecodeBox/pull/129))
- validate imported argument values against their definitions ([`3d5a79e`](https://github.com/OWASP/DecodeBox/commit/3d5a79e085b4f300421ae87007a724b722ccf277), [#109](https://github.com/OWASP/DecodeBox/pull/109))

### SDK Distribution

- SDK archive for version `0.4.0` is available in the [SDK v1 directory](https://github.com/OWASP/DecodeBox/tree/gh-pages/sdk/v1).

## [0.3.5](https://github.com/OWASP/DecodeBox/compare/v0.3.4...v0.3.5) (2026-12-05)

### Fixed

- **docs:** preserve portal routes and verify published operation pages ([`9d220ce`](https://github.com/OWASP/DecodeBox/commit/9d220cea24e6ad1e9ed79a8c97b72120f9a42f22), [#57](https://github.com/OWASP/DecodeBox/pull/57))
- **network:** read IPv6 addresses that end in an IPv4 address ([`d9183fc`](https://github.com/OWASP/DecodeBox/commit/d9183fc796534cd63ae1e0a3f89147a4eee9d27b), [#63](https://github.com/OWASP/DecodeBox/pull/63))
- **network:** refuse stray colons in IPv6 addresses ([`42465f8`](https://github.com/OWASP/DecodeBox/commit/42465f8f2f381f3307bce8b731e8b120702f10d2))
- **network:** require :: to stand for at least one IPv6 group ([`4d9e9f9`](https://github.com/OWASP/DecodeBox/commit/4d9e9f91253acd740a68bdb77278571ac402131b))
- **network:** validate embedded IPv4 the same way in both IPv6 parsers ([`f8b736e`](https://github.com/OWASP/DecodeBox/commit/f8b736e251fc47018b22e38be143a4a9831009dd))

## [0.3.4](https://github.com/OWASP/DecodeBox/compare/v0.3.3...v0.3.4) (2026-12-03)

### Fixed

- **encodings:** decode uuencode lines whose trailing spaces were stripped ([`1c961e8`](https://github.com/OWASP/DecodeBox/commit/1c961e87f032bc4d6d2e4b52e4b8a3e4d89f46d3), [#60](https://github.com/OWASP/DecodeBox/pull/60))
- **encodings:** enforce the output limit while uudecoding ([`efb10fb`](https://github.com/OWASP/DecodeBox/commit/efb10fb51a17dd7efb1ca0c75910d7c08e212e5c))
- **engine:** report the correct step after Fork ignores an error ([`86428bc`](https://github.com/OWASP/DecodeBox/commit/86428bce9022a3bd94cb9a309a15cfc67ff50f90), [#67](https://github.com/OWASP/DecodeBox/pull/67))
- **pages:** decouple latest publication from SDK archives ([`69998b4`](https://github.com/OWASP/DecodeBox/commit/69998b4c2b5184bb0e2d96ac7b830921b089940d), [#66](https://github.com/OWASP/DecodeBox/pull/66))
- **release:** fail closed on missing publication metadata ([`5262859`](https://github.com/OWASP/DecodeBox/commit/5262859f8ad77ade40a7b55ba8eae0a4992c4a3f))
- **release:** isolate archive publication and verify served application bytes ([`bdf6051`](https://github.com/OWASP/DecodeBox/commit/bdf6051b2931124d23afa57a50619dc047e99ad4))
- **release:** secure SDK filesystem access and archive recovery ([`2739010`](https://github.com/OWASP/DecodeBox/commit/2739010fd8d4f750a6d6afaba52a1f0a57901a6d))
- **sdk:** eliminate filesystem TOCTOU race in integrity checks ([`bbf3def`](https://github.com/OWASP/DecodeBox/commit/bbf3def80309df554f2240879b52e106c95ecc18))
- **sdk:** gate Pages publication on verified source and CI ([`19317ab`](https://github.com/OWASP/DecodeBox/commit/19317ab508fc02629f0908ef3bf695a5dd99e719))
- **sdk:** separate latest deployment from official archives ([`3e412d6`](https://github.com/OWASP/DecodeBox/commit/3e412d6031084bae406c303adda650d8b9a853dd))
- **sdk:** validate opened files before reading on both platforms ([`66546de`](https://github.com/OWASP/DecodeBox/commit/66546defdfddd98d39bce5db41a4f0612b87ddb1))

## [0.3.3](https://github.com/OWASP/DecodeBox/compare/v0.3.2...v0.3.3) (2026-12-01)

### Fixed

- **encodings:** refuse punctuation in Punycode digits ([`6da262b`](https://github.com/OWASP/DecodeBox/commit/6da262b77f8c81a105559eab3e811164b753fd65), [#51](https://github.com/OWASP/DecodeBox/pull/51))

## [0.3.2](https://github.com/OWASP/DecodeBox/compare/v0.3.1...v0.3.2) (2026-12-01)

### Fixed

- **encodings:** refuse Base45 and Base85 groups that overflow ([`8942e27`](https://github.com/OWASP/DecodeBox/commit/8942e27f14ef576d348c1c8f1be282226ca1b090), [#50](https://github.com/OWASP/DecodeBox/pull/50))
- **security:** update vulnerable development dependencies ([`890ce64`](https://github.com/OWASP/DecodeBox/commit/890ce64f6ff63ac975eeb5d04aa618e9eb71850f), [#52](https://github.com/OWASP/DecodeBox/pull/52))
- **security:** Update vulnerable development dependencies ([`c3aa5cb`](https://github.com/OWASP/DecodeBox/commit/c3aa5cb8f62977c08fbfdb460a01879c7d07cbfe))

## [0.3.1](https://github.com/OWASP/DecodeBox/compare/v0.3.0...v0.3.1) (2026-11-29)

### Fixed

- **mobile:** keep navigation visible in Search and CTF ([`d18362b`](https://github.com/OWASP/DecodeBox/commit/d18362bc688ea75166ceb1a7f610ae2d3e3e0a80), [#47](https://github.com/OWASP/DecodeBox/pull/47))
- **mobile:** keep navigation visible in Search/CTF ([`b22f3f3`](https://github.com/OWASP/DecodeBox/commit/b22f3f335b873a6ae4bd479118652424e7a17537))
- **release:** improve contributor attribution and release assets ([`e59438b`](https://github.com/OWASP/DecodeBox/commit/e59438b9dadc5757bf8ee70999ab2d7b5c49a71d), [#45](https://github.com/OWASP/DecodeBox/pull/45))

## [0.3.0](https://github.com/OWASP/DecodeBox/compare/v0.2.0...v0.3.0) (2026-11-29)

### Added

- introduce standalone JavaScript SDK ([`2e9aa51`](https://github.com/OWASP/DecodeBox/commit/2e9aa51f74d2f2f7c5d7f34f0326fd0235ff52de), [#41](https://github.com/OWASP/DecodeBox/pull/41))
- **sdk:** integrate Java and browser providers with the shared engine ([`5b41c1d`](https://github.com/OWASP/DecodeBox/commit/5b41c1d56bc122daa6a26ae0c2b3a04caa8b0b93))

### Changed

- **repo:** group application entry points and engine regression tests ([`3256e9f`](https://github.com/OWASP/DecodeBox/commit/3256e9fd0dd69a1ca29e191990cb8502fe64ca01))

### Fixed

- add mobile entry and exit for the Search/CTF view ([`b8e555d`](https://github.com/OWASP/DecodeBox/commit/b8e555db5d833eb5df78bbfc56aa8e029213cba9), [#44](https://github.com/OWASP/DecodeBox/pull/44))
- add mobile Search/CTF navigation ([`3223d1d`](https://github.com/OWASP/DecodeBox/commit/3223d1d932f7e001822139b67381f47e92e90b35))
- clear stale recipe message after a successful delete ([`431c440`](https://github.com/OWASP/DecodeBox/commit/431c440bb0cc69dec3c2ab19f5f7d48a8e575780), [#42](https://github.com/OWASP/DecodeBox/pull/42))
- report saved recipe storage failures ([`077c968`](https://github.com/OWASP/DecodeBox/commit/077c968e1235e2984f22b484d236e1739db66d0e))
- **sdk:** enforce GraalJS key ownership and validate JWK imports ([`059a519`](https://github.com/OWASP/DecodeBox/commit/059a519c39de47d7600125394403c291a5690a13))
- **sdk:** preserve UTF-8 in classic scripts on legacy pages ([`a9c4253`](https://github.com/OWASP/DecodeBox/commit/a9c4253aeee328257d3d37ce5f0f1f54cfc89cf5))

## [0.2.0](https://github.com/OWASP/DecodeBox/compare/v0.1.2...v0.2.0) (2026-11-25)

### Added

- add client-side import/export for saved recipes ([`64a6947`](https://github.com/OWASP/DecodeBox/commit/64a6947c6deb7513b5d011b6ffc87e02e4d3c2c4))

### Fixed

- enforce operation-aware import validation and normalization persistence ([`6be1e0f`](https://github.com/OWASP/DecodeBox/commit/6be1e0fa65f00c68fae01735b8adab5e385a50a4))
- fail closed on empty catalogue and keep normalized recipes in sync ([`ea2f60e`](https://github.com/OWASP/DecodeBox/commit/ea2f60ebdbdc5b0211aa885e61e86c40b1b92791))
- guard saved recipe loading during startup ([`9b9c7af`](https://github.com/OWASP/DecodeBox/commit/9b9c7af36c875148cda82ea455f15c8f286b7d69))
- keep malformed recipes dropped while validating imported args ([`3f9a48c`](https://github.com/OWASP/DecodeBox/commit/3f9a48c3f1deedf8570334e26f86ae88f70c83b2))
- preserve toggleString values and validate toggle format separately ([`de495b0`](https://github.com/OWASP/DecodeBox/commit/de495b020c90fd7c9e1e2f91c54720dba50bcfa3))
- revalidate saved recipes once operations load ([`1cc1f10`](https://github.com/OWASP/DecodeBox/commit/1cc1f106528069dacc060d9dbd5b50fae858c02b))
- validate imported args against operation defs and enforce export version ([`f059f27`](https://github.com/OWASP/DecodeBox/commit/f059f277698982bdc076c1bca593e1da0a329ef8))
- validate toggle values and preserve safe arg metadata ([`8b62495`](https://github.com/OWASP/DecodeBox/commit/8b62495741526ffd5eb8caaa6b265583a193834b))

## [0.1.2](https://github.com/OWASP/DecodeBox/compare/v0.1.1...v0.1.2) (2026-11-23)

### Fixed

- make HelpDialog modifier labels platform-aware and drop stopPropagation ([`28cbd2e`](https://github.com/OWASP/DecodeBox/commit/28cbd2eb00f06ed6924619a9526953292f5b262c))
- make keyboard shortcuts work and read correctly on macOS ([`89f72e8`](https://github.com/OWASP/DecodeBox/commit/89f72e8cc93422282b1ad9bc75e28a39ada52152))

## [0.1.1](https://github.com/OWASP/DecodeBox/compare/v0.1.0...v0.1.1) (2026-11-22)

### Fixed

- auto-expand newly created favorites and recent sections ([`7805925`](https://github.com/OWASP/DecodeBox/commit/7805925b543158fe65e4d5486a8b12849bddf431))
- improve sidebar quick-access defaults ([`25e50ae`](https://github.com/OWASP/DecodeBox/commit/25e50aee69509511979e2c53b622a6bb89bd0d29))

## [Unreleased]

Changes planned for the next release will be documented here.

## [0.1.0] - 2026-11-20

Initial public release of OWASP DecodeBox.

### Added

- Added a standalone, self-contained HTML build for offline use.
- Added a DecodeBox screenshot to the README.
- Added a demo video to the README.
- Added GitHub Scorecard workflow configuration.
- Added read-back checks for IP formats written by `change-ip-format`.

### Changed

- Improved automatic IPv4 format detection.
- Improved non-ASCII text matching in search, filtering, and identifier operations.
- Refined project branding and README presentation.
- Updated the project tagline to "Encode. Decode. Identify."
- Set `https://decodebox.owasp.org/` as the official project website.

### Fixed

- Fixed a CSV detection issue that could cause the application to hang.
- Fixed Search view behavior when handling incomplete queries.
- Fixed the mobile output bar.
- Fixed output scrolling behavior.
- Addressed issues identified through property-based testing.
- Resolved reported CodeQL alerts and Scorecard findings.

### Security

- Addressed CodeQL alerts.
- Improved security-related project checks through Scorecard findings and remediation.

### Maintenance

- Updated dependencies through Dependabot monthly maintenance groups.
- Applied dependency updates across multiple ecosystems.

### Contributors

Thanks to everyone who contributed to this release:

- [@m4sh-wacker](https://github.com/m4sh-wacker)
- [@arpitjain099](https://github.com/arpitjain099)
- [Dependabot Bot](https://github.com/apps/dependabot)

---

[0.1.0]: https://github.com/OWASP/DecodeBox/releases/tag/v0.1.0
