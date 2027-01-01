# Changelog

All notable changes to OWASP DecodeBox are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/).

## [0.5.0](https://github.com/OWASP/DecodeBox/compare/v0.4.0...v0.5.0) (2027-01-01)

### Added

- add Alt+H shortcut to toggle Help dialog ([#322](https://github.com/OWASP/DecodeBox/pull/322)) ([`575e899`](https://github.com/OWASP/DecodeBox/commit/575e899fda90fcd48dd0cdaad812e7b78230ac37))
- add search filter to saved recipes library ([`759b166`](https://github.com/OWASP/DecodeBox/commit/759b166907077d7383036c4ba39756f40843567a), [#206](https://github.com/OWASP/DecodeBox/pull/206))
- **analysis:** report Nano (XNO) addresses as wallet indicators ([`e737701`](https://github.com/OWASP/DecodeBox/commit/e7377018796c1ddc5525ae44cee0c201d5503123), [#176](https://github.com/OWASP/DecodeBox/pull/176))
- **cli:** add bake command for files and stdin ([#348](https://github.com/OWASP/DecodeBox/pull/348)) ([`b1c8a76`](https://github.com/OWASP/DecodeBox/commit/b1c8a76f364df016207c762931450d64c724a44c))
- **cli:** add format identification for files and stdin ([`acc5f84`](https://github.com/OWASP/DecodeBox/commit/acc5f84034c30d65caa6351e0a72f9ac4eae2196), [#299](https://github.com/OWASP/DecodeBox/pull/299))
- **cli:** add standalone npm package with verified SDK ([`b3b09c7`](https://github.com/OWASP/DecodeBox/commit/b3b09c787ca5413647009dfb7fa53f6a9dde29eb), [#160](https://github.com/OWASP/DecodeBox/pull/160))
- **cli:** analyse files and stdin with a versioned JSON report ([`06082a5`](https://github.com/OWASP/DecodeBox/commit/06082a5ff99a1552c19346c5737e484f7772ceb2), [#183](https://github.com/OWASP/DecodeBox/pull/183))
- **cli:** analyse files and stdin with a versioned JSON report ([`0d7a3a0`](https://github.com/OWASP/DecodeBox/commit/0d7a3a01e0b4b2926a08fbfb80b9a3568b158823)), closes [#150](https://github.com/OWASP/DecodeBox/issues/150)
- **cli:** detect formats in files and stdin with a versioned JSON report ([`2d34c0d`](https://github.com/OWASP/DecodeBox/commit/2d34c0d7c0294c7a98f8e2ed609e486989e6a27c), [#264](https://github.com/OWASP/DecodeBox/pull/264))
- **cli:** identify formats in files and stdin ([`fff3e48`](https://github.com/OWASP/DecodeBox/commit/fff3e48bd5878789b7441bfe18172bea3614bced))
- **cli:** trace automatic decoding from files and stdin ([#321](https://github.com/OWASP/DecodeBox/pull/321)) ([`5d8a97a`](https://github.com/OWASP/DecodeBox/commit/5d8a97a21c8df81511ca495b5e6c8f2d465a4bc7))
- **count-occurrences:** add opt-in case-insensitive matching ([`c81dfa0`](https://github.com/OWASP/DecodeBox/commit/c81dfa0b7351ceb96ed87a62b082175d2275fdc0), [#229](https://github.com/OWASP/DecodeBox/pull/229))
- **docs:** keep hidden arguments out of the runner and SDK example ([`1dc5021`](https://github.com/OWASP/DecodeBox/commit/1dc50215fe7cedc24c49dd66e2cb5e128179b13b), [#205](https://github.com/OWASP/DecodeBox/pull/205))
- **engine:** annotate codec operation directions ([`5aa64ae`](https://github.com/OWASP/DecodeBox/commit/5aa64ae3b44aca22b1c8f43a73bb88749ddcc59d), [#198](https://github.com/OWASP/DecodeBox/pull/198))
- **engine:** describe conditional operation arguments ([`ce79028`](https://github.com/OWASP/DecodeBox/commit/ce79028002d470cbe5035ff46ff19bd00fefa0d7))
- **forensics:** support explicit UTF-16LE alignments and refine automatic selection ([`486b97b`](https://github.com/OWASP/DecodeBox/commit/486b97b747e75fc26ad3d3c1680b6b25bbb6755f))
- **forensics:** support UTF-16LE in Extract strings ([`7756d81`](https://github.com/OWASP/DecodeBox/commit/7756d818e22193dbdc523c7d4f39461c0d90ec4b))
- **lib:** add SDK recipe code generator and parity tests ([`652ee1f`](https://github.com/OWASP/DecodeBox/commit/652ee1fb1b063ca40dd7d6a817061250834132d1), [#266](https://github.com/OWASP/DecodeBox/pull/266))
- **sdk:** add explicit codec direction metadata ([`5274088`](https://github.com/OWASP/DecodeBox/commit/5274088091f076fab4904dded11ce81b97c92f6d))
- **sdk:** define public codec metadata types ([`bc2461e`](https://github.com/OWASP/DecodeBox/commit/bc2461e9c818db44459e6cea2caa3da6da74453a))
- **sdk:** expose codec metadata in operations ([`fc6623c`](https://github.com/OWASP/DecodeBox/commit/fc6623cf357e85abe431e3234d5941eb14bf77be))
- **share:** flag credential-shaped values in unmarked arguments ([#192](https://github.com/OWASP/DecodeBox/issues/192)) ([`5435ff1`](https://github.com/OWASP/DecodeBox/commit/5435ff1b0bccb2e8af4584f131f465ecc2b90dca), [#249](https://github.com/OWASP/DecodeBox/pull/249))
- **share:** warn before sharing sensitive recipe arguments ([`de9241b`](https://github.com/OWASP/DecodeBox/commit/de9241b70c1b5e25f6cbee7cd7b9bedc8b7b320d), [#225](https://github.com/OWASP/DecodeBox/pull/225))
- **sort:** add numeric line ordering ([`80f9798`](https://github.com/OWASP/DecodeBox/commit/80f97989777619ee3da9a86aaac12054f1c4c0d5), [#230](https://github.com/OWASP/DecodeBox/pull/230))
- **ui:** add SDK code tab and sanitization to ShareDialog ([#344](https://github.com/OWASP/DecodeBox/pull/344)) ([`385ca82`](https://github.com/OWASP/DecodeBox/commit/385ca82668a10e059db813d6b1aff7de8bef5c4a))
- **ui:** show dependent arguments when their controlling option matches ([`1bfbe48`](https://github.com/OWASP/DecodeBox/commit/1bfbe4838453c15f00aa4943031265e601b3c6b4))
- **workbench:** inspect saved recipes before loading ([#340](https://github.com/OWASP/DecodeBox/pull/340)) ([`b44b1b4`](https://github.com/OWASP/DecodeBox/commit/b44b1b4c18ae78c2969a31d5e66b29437d8ee1ab))

### Changed

- **asn1:** keep OID arcs as bigint strings while decoding ([`b6848fa`](https://github.com/OWASP/DecodeBox/commit/b6848fa4e6449d76af440394e00c0d29114aeb28), [#245](https://github.com/OWASP/DecodeBox/pull/245))
- **encodings:** convert Base58 by splitting the number in halves ([`bd9d2ff`](https://github.com/OWASP/DecodeBox/commit/bd9d2ffbfdd98468e18e7d11afd3e7de68927962), [#181](https://github.com/OWASP/DecodeBox/pull/181))
- **json:** reuse the shared formatter set in the text adapter ([`768981f`](https://github.com/OWASP/DecodeBox/commit/768981fe015dc378d7330f26f4a152b7274d9bd4), [#257](https://github.com/OWASP/DecodeBox/pull/257))
- **json:** share formatter IDs and distinguish literal SDK text from bytes ([`a5ad497`](https://github.com/OWASP/DecodeBox/commit/a5ad497e883a456af39c50ac7f2bd99b7c2fe9c3))
- **tests:** consolidate test suites under root tests directory ([`d85aa61`](https://github.com/OWASP/DecodeBox/commit/d85aa61fad7b38cbb353ccc15d47a0d609d8ccdc), [#197](https://github.com/OWASP/DecodeBox/pull/197))
- **tests:** move app and component tests ([`13c3fc8`](https://github.com/OWASP/DecodeBox/commit/13c3fc8716880a05fc4479c8e9f9b492a346101e))
- **tests:** move engine test suite ([`dbf2531`](https://github.com/OWASP/DecodeBox/commit/dbf253181d74770c2ac61944785cdc93a31682f8))
- **tests:** move hooks lib sdk and store tests ([`4750dc5`](https://github.com/OWASP/DecodeBox/commit/4750dc54cd615775330e2c00a42c3b6191b38980))
- **tests:** move SDK distribution tests ([`f3e2b52`](https://github.com/OWASP/DecodeBox/commit/f3e2b52b18be4f27855c12ad46481ed4758fd94e))
- **tests:** update tooling paths and documentation ([`bc7dab5`](https://github.com/OWASP/DecodeBox/commit/bc7dab57c3ca1d7000c00e8f1df29d73bb21e8b3))
- **ui:** bound Hexdump rendering for large outputs ([#342](https://github.com/OWASP/DecodeBox/pull/342)) ([`0ec1654`](https://github.com/OWASP/DecodeBox/commit/0ec16545742dcaf4d0a531525f86f051d296b02c)), closes [#193](https://github.com/OWASP/DecodeBox/issues/193)
- **ui:** bound JsonView tokenization and DOM nodes for large payloads ([`f2d056c`](https://github.com/OWASP/DecodeBox/commit/f2d056cc05745587568826b6359c58377ebeaa8c), [#211](https://github.com/OWASP/DecodeBox/pull/211))
- **ui:** guard InputPane file loading and memoize input metrics ([#250](https://github.com/OWASP/DecodeBox/pull/250)) ([`7562508`](https://github.com/OWASP/DecodeBox/commit/756250886053d905f31523e5d9b9f6c80514bf5e))
- **ui:** memoize OutputPane formatting and clean up copy timer ([`67d5c63`](https://github.com/OWASP/DecodeBox/commit/67d5c6323f61f99aaca7e1cb01de54f4fe967a63), [#214](https://github.com/OWASP/DecodeBox/pull/214))
- **ui:** reuse memoized bytes across OutputPane text, image, and download ([`d985e26`](https://github.com/OWASP/DecodeBox/commit/d985e2610e964e750f023e241d3f2c9eb5e6f925), [#237](https://github.com/OWASP/DecodeBox/pull/237))

### Fixed

- address file-open review notes ([`f395aae`](https://github.com/OWASP/DecodeBox/commit/f395aaeea9d38faa784e459078dd56e51a5d96e4), [#199](https://github.com/OWASP/DecodeBox/pull/199))
- allow line-wrapped delimited hex in detection ([`c993d0b`](https://github.com/OWASP/DecodeBox/commit/c993d0b2d2c3a2ebb254c3cf98e6469ffb6ee67e), [#172](https://github.com/OWASP/DecodeBox/pull/172))
- allow whitespace-grouped hex and reject mixed separators ([`7f87048`](https://github.com/OWASP/DecodeBox/commit/7f87048f69a5e4ccf6e5eaf22d8c452dbad71c11))
- **analysis:** report truncation when node budget skips embedded scanning ([#261](https://github.com/OWASP/DecodeBox/pull/261)) ([`b14951e`](https://github.com/OWASP/DecodeBox/commit/b14951ea44cf8efa688054d43cd2023facc30d53))
- **analysis:** tighten sql-injection and command-injection finding rules ([#384](https://github.com/OWASP/DecodeBox/pull/384)) ([`df90c01`](https://github.com/OWASP/DecodeBox/commit/df90c01dbe12ebf4ef3858763bdd7d0115c0b899))
- **archives:** preserve non-BMP text in lzstring-compress ([`270a652`](https://github.com/OWASP/DecodeBox/commit/270a652d3819985162adc1228d8f431201997b72), [#283](https://github.com/OWASP/DecodeBox/pull/283))
- **arithmetic:** normalise Extended GCD coefficients for negative inputs ([`a09f640`](https://github.com/OWASP/DecodeBox/commit/a09f64071ee19992255512c88e410331109d4587), [#293](https://github.com/OWASP/DecodeBox/pull/293))
- **asn1:** compute OpenSSH SHA-256 fingerprint in parse-ssh-host-key ([`21dbaa4`](https://github.com/OWASP/DecodeBox/commit/21dbaa4264dbe49c50085faea4e549353ea41ff8), [#253](https://github.com/OWASP/DecodeBox/pull/253))
- **asn1:** decode first OID subidentifier above 79 per X.690 ([`99538e0`](https://github.com/OWASP/DecodeBox/commit/99538e00407459afddc61388a951da2b49e69370))
- **asn1:** distinguish OID value bytes from DER and validate base-128 groups ([`3d29b6c`](https://github.com/OWASP/DecodeBox/commit/3d29b6c24520cbbdd3ee501e01500987e42364bb))
- **asn1:** encode large OID arcs with BigInt and reject truncated input ([`575a2a4`](https://github.com/OWASP/DecodeBox/commit/575a2a40e27cd4ea08792c61f1d9c7eab659dc44))
- **bit-shift:** sign-extend all vacated bits on arithmetic right shift ([`163c112`](https://github.com/OWASP/DecodeBox/commit/163c112071dc6e088a4852caa05dbdf83aa4b14d), [#289](https://github.com/OWASP/DecodeBox/pull/289))
- **cbor:** reject invalid chunks in indefinite-length strings ([#310](https://github.com/OWASP/DecodeBox/pull/310)) ([`ee5fa21`](https://github.com/OWASP/DecodeBox/commit/ee5fa214069b14bd8dec73f8eca6249357c885b7))
- **checksums:** fold every carry in tcp-ip-checksum ([`a365f98`](https://github.com/OWASP/DecodeBox/commit/a365f9831947d3475d2686794b6e1d87744dba2f), [#282](https://github.com/OWASP/DecodeBox/pull/282))
- **checksums:** generate valid Luhn check digits ([`976db0d`](https://github.com/OWASP/DecodeBox/commit/976db0de20aa92b33ff735d72456e5c1cc6c39e5), [#296](https://github.com/OWASP/DecodeBox/pull/296))
- **ci:** reject unrelated changes when retrying CLI SDK updates ([`9ff74ad`](https://github.com/OWASP/DecodeBox/commit/9ff74ad94ab9e72c760b8e0e77a9f0ac825224e3), [#231](https://github.com/OWASP/DecodeBox/pull/231))
- **cli:** guard input limits and verify detection sampling on SDK updates ([`1a329f7`](https://github.com/OWASP/DecodeBox/commit/1a329f77d6c8a27700d3581156cd5c6fb99e748a))
- **cli:** pin the bundled SDK to the verified v0.4.0 archive ([`22dc22c`](https://github.com/OWASP/DecodeBox/commit/22dc22cf74b32a9b880d7e56236fae30c513e6ac), [#212](https://github.com/OWASP/DecodeBox/pull/212))
- **cli:** preserve stream error codes and count indicator kinds safely ([`0b2747c`](https://github.com/OWASP/DecodeBox/commit/0b2747c9726b26e7148d54746f507e4026a88fbc))
- **cli:** update SDK pin to 0.4.0 and harden loader ([`5317f75`](https://github.com/OWASP/DecodeBox/commit/5317f759851b1d62d804ff812e362af8b52aae0c))
- colon-delimited hex input ([`e2c185c`](https://github.com/OWASP/DecodeBox/commit/e2c185ceaca33a66c81e5d3dccedfbf2ece60f01))
- **csv:** preserve large integer IDs and leave missing fields empty ([#336](https://github.com/OWASP/DecodeBox/pull/336)) ([`0f6521d`](https://github.com/OWASP/DecodeBox/commit/0f6521d05bfcc66ec6023448bd52688d1a2c0c68))
- **csv:** reject unterminated fields and preserve quoted line breaks ([`88cb159`](https://github.com/OWASP/DecodeBox/commit/88cb1592b745309b494da6ccce3925183d2ead0b), [#210](https://github.com/OWASP/DecodeBox/pull/210))
- **ctf:** match A/B Baconian args and multi-word A1Z26 delimiters in alphabet hints ([#345](https://github.com/OWASP/DecodeBox/pull/345)) ([`633ebba`](https://github.com/OWASP/DecodeBox/commit/633ebbad6547b0a6a9837724a037c8906636e508))
- **datetime:** honor hexadecimal FILETIME prefixes in Auto mode ([#354](https://github.com/OWASP/DecodeBox/pull/354)) ([`71dc01a`](https://github.com/OWASP/DecodeBox/commit/71dc01a66240f803cc2feff7e0e658b94a9c82d5))
- **datetime:** reject invalid calendar dates before timezone conversion ([#337](https://github.com/OWASP/DecodeBox/pull/337)) ([`6e9633f`](https://github.com/OWASP/DecodeBox/commit/6e9633f65813947a6d0b6dd42e6b034330c0dbb0))
- **datetime:** reject invalid clock fields instead of normalizing ([#372](https://github.com/OWASP/DecodeBox/pull/372)) ([`27f5017`](https://github.com/OWASP/DecodeBox/commit/27f5017803d68f2aefec28db575e0691041150e9)), closes [#361](https://github.com/OWASP/DecodeBox/issues/361)
- decode empty input to empty output in From Hex and From Binary ([`708fff7`](https://github.com/OWASP/DecodeBox/commit/708fff72ed01f35a596afffd705e230bde0da31e), [#194](https://github.com/OWASP/DecodeBox/pull/194))
- **defang:** defang http and https in mid-line URLs ([`6956b27`](https://github.com/OWASP/DecodeBox/commit/6956b270a4137d375db63254e8e14aad8b92ae86), [#288](https://github.com/OWASP/DecodeBox/pull/288))
- **defang:** match http and https in mid-line URLs ([`0e3ab35`](https://github.com/OWASP/DecodeBox/commit/0e3ab3541d7fb5e997450d7349ece72e22f98a53))
- **detection:** handle Base64url alphabet in detect and embedded scanning ([`a389817`](https://github.com/OWASP/DecodeBox/commit/a389817a219517f99a82294ffa82d1a27d65e3b5), [#238](https://github.com/OWASP/DecodeBox/pull/238))
- **detection:** handle padded Base64url and linearize mixed-alphabet embedded check ([`8c54ac3`](https://github.com/OWASP/DecodeBox/commit/8c54ac3e840008c19ff736600b4c0b22c8f9d379))
- **detection:** identify ECDSA SSH public keys ([#273](https://github.com/OWASP/DecodeBox/pull/273)) ([`30de22c`](https://github.com/OWASP/DecodeBox/commit/30de22c50655e95569a3835664ca7ff589fd7506))
- **detection:** keep JSON layer output consistent with recipe replay ([`2a80e6c`](https://github.com/OWASP/DecodeBox/commit/2a80e6cb1a72fc38db9724aae04b0ebfd6a1a90e))
- **detection:** measure literal JSON input as UTF-8 for formatter candidates ([`6ecd07f`](https://github.com/OWASP/DecodeBox/commit/6ecd07fb4d61cf453f84cbd63466ef7fde79c0c2))
- **detection:** require readability margin for brute-force XOR ([`ce5edc3`](https://github.com/OWASP/DecodeBox/commit/ce5edc36211a65e2b72cd578b012dc8d27d3d87a), [#236](https://github.com/OWASP/DecodeBox/pull/236))
- **detection:** respect HTTP path boundaries and reject short mixed Base64 prefixes ([`d15e9a2`](https://github.com/OWASP/DecodeBox/commit/d15e9a285f38a6f668b4d4ac76f56b663d68585a))
- **detection:** tighten Base64url requirements, mixed-alphabet check, and whole-match exit in embedded scan ([`b4b0de4`](https://github.com/OWASP/DecodeBox/commit/b4b0de45738c6e34d73b1b1e5a400e7ffdaafa78))
- **detection:** validate BMP and PE headers beyond 2-byte ASCII magic ([`bfea252`](https://github.com/OWASP/DecodeBox/commit/bfea25253cee600fe16c50392a3362c51463087d), [#267](https://github.com/OWASP/DecodeBox/pull/267))
- **detection:** validate IPv4 octets in artefact matching ([#365](https://github.com/OWASP/DecodeBox/pull/365)) ([`c638337`](https://github.com/OWASP/DecodeBox/commit/c6383373c214320e669150f4c69389f71487c18d)), closes [#357](https://github.com/OWASP/DecodeBox/issues/357)
- discard a failed recipe result when its input or steps change ([`f7a37f5`](https://github.com/OWASP/DecodeBox/commit/f7a37f5ef8f5e9f6b1c231f75ed261caa1006ab3), [#201](https://github.com/OWASP/DecodeBox/pull/201))
- **docs:** override parse5 in unhead to patched 8.1.1 ([`736a6de`](https://github.com/OWASP/DecodeBox/commit/736a6de57d2732298292e056a73f5a3bb6f29dc6), [#178](https://github.com/OWASP/DecodeBox/pull/178))
- drop stale worker analysis results on input change ([`9de094b`](https://github.com/OWASP/DecodeBox/commit/9de094bf655c4ec431d5c928490bd9c231db996f), [#207](https://github.com/OWASP/DecodeBox/pull/207))
- **elf:** preserve full 64-bit entry point ([`1e533e5`](https://github.com/OWASP/DecodeBox/commit/1e533e503dbbf35fc7f3ff60501ce8476ef6d48f), [#276](https://github.com/OWASP/DecodeBox/pull/276))
- **encoding:** respect the UTF-16 byte order mark removal option ([`c17c418`](https://github.com/OWASP/DecodeBox/commit/c17c4187e179a519f62a5c4279f844a2f33f9761), [#271](https://github.com/OWASP/DecodeBox/pull/271))
- **encodings:** decode empty input to empty output in From Hex and From Binary ([`3dc1da7`](https://github.com/OWASP/DecodeBox/commit/3dc1da7b7cb6ef9c797d01a59592aa29991eb4cd))
- **engine:** isolate fork/subsection branch state and scope jump labels ([`9da4f63`](https://github.com/OWASP/DecodeBox/commit/9da4f6346916f857bed8f7f4acb0484b6c52b121), [#297](https://github.com/OWASP/DecodeBox/pull/297))
- **engine:** register Unicode text adapters and gate input conversion on text readers ([#326](https://github.com/OWASP/DecodeBox/pull/326)) ([`99748f5`](https://github.com/OWASP/DecodeBox/commit/99748f543d00a41d3ed26c2d44dc3a531334d056))
- escape backslashes before pipes in indicator values ([`ce53a88`](https://github.com/OWASP/DecodeBox/commit/ce53a88d16f6391fbf874bcfe6d8b0ddb56e77c7), [#169](https://github.com/OWASP/DecodeBox/pull/169))
- **extractors:** preserve leading plus signs in email addresses ([`c759205`](https://github.com/OWASP/DecodeBox/commit/c7592052e27d50f85255232f0fb4f695c5400d02), [#232](https://github.com/OWASP/DecodeBox/pull/232))
- flag truncated analysis scans ([`1b5e02a`](https://github.com/OWASP/DecodeBox/commit/1b5e02aa59af14e8c499423395688a46fd75b26a), [#188](https://github.com/OWASP/DecodeBox/pull/188))
- flag truncated analysis when indicator/finding scans hit limits ([`d5cfce0`](https://github.com/OWASP/DecodeBox/commit/d5cfce07cadc2166b43e01bc696e759f80ef8bae))
- focus the Operations input on render without polling the document ([`db22a17`](https://github.com/OWASP/DecodeBox/commit/db22a177e5fee02da9613e87f4072825e6277d42), [#190](https://github.com/OWASP/DecodeBox/pull/190))
- **forensics:** distinguish shifted Latin-1 tails and leading gaps in UTF-16LE ([`ccc7eb7`](https://github.com/OWASP/DecodeBox/commit/ccc7eb7c8d2d1feb58124717f30b925479d86f41))
- **forensics:** preserve mixed-script UTF-16LE runs across byte alignments ([`0a0f294`](https://github.com/OWASP/DecodeBox/commit/0a0f2947ee5e81eb3a94ad072f69cd1ebd77a5ee))
- **forensics:** preserve UTF-16LE runs across partial bytes and padded separators ([`7d0fd52`](https://github.com/OWASP/DecodeBox/commit/7d0fd525f756693cb3b326bd3c9f2f434bd8e051))
- **hexdump:** verify the final offset before discarding a trailing hex line ([`6132d70`](https://github.com/OWASP/DecodeBox/commit/6132d700e259531d0ce3ef8b69fbebbac4c97235), [#209](https://github.com/OWASP/DecodeBox/pull/209))
- hide stale error banner and test step-1 failure ([`dcb5f62`](https://github.com/OWASP/DecodeBox/commit/dcb5f62264ca9ded17eed6082da2dac16784d511))
- ignore trailing length line in from-hexdump ([`18887be`](https://github.com/OWASP/DecodeBox/commit/18887be064f80128e96f3680237b0ef0f2204374))
- **json-escape:** preserve surrogate pairs in ASCII-only output ([`725e7f5`](https://github.com/OWASP/DecodeBox/commit/725e7f59681af4d4ea93cefc4ab2d089e0b6c89f), [#228](https://github.com/OWASP/DecodeBox/pull/228))
- **json:** preserve exact number tokens during formatting and preview ([`e705613`](https://github.com/OWASP/DecodeBox/commit/e7056138a3c9c02707d647f1ca172d31292c31d4), [#235](https://github.com/OWASP/DecodeBox/pull/235))
- **json:** preserve exact numeric IDs in formatting and preview ([`4fdf251`](https://github.com/OWASP/DecodeBox/commit/4fdf25166eac57797bac3c8bc53e0d8ce7fdbdb9))
- **json:** preserve UTF-8 across formatting and subsequent recipe steps ([`81cf5b9`](https://github.com/OWASP/DecodeBox/commit/81cf5b99fa275f934147e34179356ffc354dc168))
- **json:** report parse errors against the original input ([`6f824f6`](https://github.com/OWASP/DecodeBox/commit/6f824f60ea50e6ea2c3cdc4a970b10199a86d2b0))
- **jwt:** preserve exact numeric claims in Decode and Inspect ([#339](https://github.com/OWASP/DecodeBox/pull/339)) ([`0f748dd`](https://github.com/OWASP/DecodeBox/commit/0f748dd4dbfd50954d9731f008fbe006fb3fb1f0))
- keep loaded file state in sync ([`d71269a`](https://github.com/OWASP/DecodeBox/commit/d71269addd108dd86ea7c3c9ae453479159b1a8f))
- keep the file name with the current input across pane changes ([`543d7f6`](https://github.com/OWASP/DecodeBox/commit/543d7f60ea0c8a2c6c4569bb84bb6e6de66d627b))
- leave layer search on mobile and request focus in Operations ([`d8b365d`](https://github.com/OWASP/DecodeBox/commit/d8b365d85d6228d276cf9326f5a4d5a01e0d716f))
- **markup:** ignore '&gt;' inside quoted tag attributes ([`307e669`](https://github.com/OWASP/DecodeBox/commit/307e6692e49c04856d55918cfd56693c81736067), [#295](https://github.com/OWASP/DecodeBox/pull/295))
- move hex delimiter validation to from-hex detection.test ([`f268741`](https://github.com/OWASP/DecodeBox/commit/f268741d0f3579000088be5df9a91f3f12873489))
- **network:** compress the longest zero run in parse-ipv6-address ([`a4ba9d9`](https://github.com/OWASP/DecodeBox/commit/a4ba9d971f29219126a2a8e241ca48e41aa46bc4), [#246](https://github.com/OWASP/DecodeBox/pull/246))
- **numbers:** format and parse signed hexadecimal in text-integer ([#368](https://github.com/OWASP/DecodeBox/pull/368)) ([`93755f1`](https://github.com/OWASP/DecodeBox/commit/93755f1862245f34b3a22eab90a0d30763ddbc0d)), closes [#359](https://github.com/OWASP/DecodeBox/issues/359)
- **numbers:** reject a second radix point in From Base ([#355](https://github.com/OWASP/DecodeBox/pull/355)) ([`6de0a1f`](https://github.com/OWASP/DecodeBox/commit/6de0a1f25996713a1add483b7c0c53ba7f9204ef))
- open operations pane on navbar search click ([`39cc4ed`](https://github.com/OWASP/DecodeBox/commit/39cc4edd2f1e288d992bae7745b3de06964a1b60))
- **packets:** respect IPv4 and UDP lengths when stripping headers ([#346](https://github.com/OWASP/DecodeBox/pull/346)) ([`a48caca`](https://github.com/OWASP/DecodeBox/commit/a48caca8b663a33fc339d70cfbb09a7718727030))
- **php:** count UTF-8 bytes in PHP serialization ([#286](https://github.com/OWASP/DecodeBox/pull/286)) ([`72396d1`](https://github.com/OWASP/DecodeBox/commit/72396d179ea2548d88a47ffefdf58cb1b3f98c79))
- preserve backslashes before pipes in indicator tables ([`f2aae93`](https://github.com/OWASP/DecodeBox/commit/f2aae93eb6a8e4357575a7dfc28cb73b3cc55dae))
- preserve backslashes in indicator code spans ([`357e76d`](https://github.com/OWASP/DecodeBox/commit/357e76de3dd71807631df2f2b86cc6d87fda73b4))
- preserve explicit empty records in parseCsv ([`f2923b9`](https://github.com/OWASP/DecodeBox/commit/f2923b9066c1f0f03b87f7edcea4b4e61c2785b1))
- preserve precision for 64-bit integers in CBOR, MessagePack and BSON ([`2be2a88`](https://github.com/OWASP/DecodeBox/commit/2be2a888fdddb6f7326c085040ec054dfe6eb736), [#303](https://github.com/OWASP/DecodeBox/pull/303))
- preserve precision for 64-bit integers in CBOR, MessagePack, and BSON ([`8cecf9e`](https://github.com/OWASP/DecodeBox/commit/8cecf9ecdaf8a232bd03ea199267993394bdf6e1))
- **quoted-printable:** reject an escape cut short at the end of input ([`8710218`](https://github.com/OWASP/DecodeBox/commit/87102184cbaed6dc5e79f63ccc3605a535b37c33), [#248](https://github.com/OWASP/DecodeBox/pull/248))
- report malformed recipe input and verify recovery ([`d8b251e`](https://github.com/OWASP/DecodeBox/commit/d8b251e7b2d89cb3873e5d809f4ae540dbce2349))
- report truncation when embedded scan exceeds 64 KiB ([#301](https://github.com/OWASP/DecodeBox/pull/301)) ([`5b40665`](https://github.com/OWASP/DecodeBox/commit/5b40665e124acb12f088315299f213c97ba6d06d))
- report truncation when layer search exceeds 524,288 characters ([#318](https://github.com/OWASP/DecodeBox/pull/318)) ([`f0f9100`](https://github.com/OWASP/DecodeBox/commit/f0f9100f2892d77ab7d01be86a64750ba387a822))
- **sdk:** distinguish strings from binary inputs during JSON detection ([`06f3038`](https://github.com/OWASP/DecodeBox/commit/06f3038086849142272de67706d7a3cb5743d4c2))
- **sdk:** isolate visibility conditions in public operation definitions ([`aeec2c5`](https://github.com/OWASP/DecodeBox/commit/aeec2c5b2c86c4dc40fac4176e2db977d3e04b0f))
- **sdk:** keep signature format conversion out of directional codecs ([`e35b7a8`](https://github.com/OWASP/DecodeBox/commit/e35b7a8c71bc42b9cb7101b3e1498cc6223e6a7f))
- **sdk:** omit text-integer until its output format can select a direction ([`dc5f2a6`](https://github.com/OWASP/DecodeBox/commit/dc5f2a65da781d5b48be4cc91922037b22823ff2))
- **sdk:** reject custom null-prototype-chain objects in record() ([`432eb30`](https://github.com/OWASP/DecodeBox/commit/432eb301386580de68df393face3b1897b52266d), [#184](https://github.com/OWASP/DecodeBox/pull/184))
- **sdk:** reject detached buffers, ignore shadowed length, and accept cross-realm plain objects ([`7512422`](https://github.com/OWASP/DecodeBox/commit/7512422bbc1efe85eeb252ebf3f6ee73c0d9cbf7))
- **sdk:** restore both string escaping codecs ([`fdb55d4`](https://github.com/OWASP/DecodeBox/commit/fdb55d4aa23faebe772399b6e8d3974b71a60145))
- **sdk:** restore NATO alphabet encoding in CodecLab ([`8439119`](https://github.com/OWASP/DecodeBox/commit/843911978df6b3bf6d399ab36d71d6a6cf889228))
- **sdk:** return Unicode JSON after the last executed formatter while preserving recipe bytes ([`19490e1`](https://github.com/OWASP/DecodeBox/commit/19490e12bc2045938506280849b12f4503356eb4))
- **sdk:** verify cross-realm Object prototype without reading toStringTag ([`a70f4fa`](https://github.com/OWASP/DecodeBox/commit/a70f4fa296fec953095e621afcf0da531da012ee))
- **sequence:** sample integer ranges wider than 32 bits ([#284](https://github.com/OWASP/DecodeBox/pull/284)) ([`56361b1`](https://github.com/OWASP/DecodeBox/commit/56361b17ef8525197e7d8d21f524f57959f392eb))
- **share:** check full arguments without rescanning connection string suffixes ([`d0d3436`](https://github.com/OWASP/DecodeBox/commit/d0d34366942b5edae0a6e09b79acb78ad7962f3b))
- **share:** flag arithmetic keys when sharing recipes ([`177bf9b`](https://github.com/OWASP/DecodeBox/commit/177bf9be871693f26f60edbafab605b5dd708fdb))
- **share:** preserve removal hints when forwarding recipes ([`3cb132e`](https://github.com/OWASP/DecodeBox/commit/3cb132e01cb6838ec9eba35e959373834ebb3b5a))
- **share:** preserve the input encoding in shared links ([`44ae8d6`](https://github.com/OWASP/DecodeBox/commit/44ae8d664301795de769efeeee9c7bfea3f270cc), [#234](https://github.com/OWASP/DecodeBox/pull/234))
- **share:** restore the input encoding with shared data ([`7f36b00`](https://github.com/OWASP/DecodeBox/commit/7f36b00237eb20a16229d6fe57f0aa826acd3b74))
- show the loaded filename in narrow panes and allow clearing empty files ([`f926ee1`](https://github.com/OWASP/DecodeBox/commit/f926ee114aac036771bcc764192dac6dbc899cba))
- **signatures:** recognise both Mach-O byte orders ([#275](https://github.com/OWASP/DecodeBox/pull/275)) ([`297aba1`](https://github.com/OWASP/DecodeBox/commit/297aba12fda5626e0d247b26c2f844797fff5be5))
- slice indicator value before escaping pipes ([`6cbe3ea`](https://github.com/OWASP/DecodeBox/commit/6cbe3eaf0415e9c46b95bf0561ac3a22a6776c3d))
- **sort:** compare large offsets and decimal values without rounding ([`2589f12`](https://github.com/OWASP/DecodeBox/commit/2589f12763bc272c25c963a9ac4f97b35bfb60a8))
- **strip-comments:** distinguish regex literals from division and recover at line breaks ([`4c09fb3`](https://github.com/OWASP/DecodeBox/commit/4c09fb364976fccb933f0f91d22a5bb60c33f1b2), [#233](https://github.com/OWASP/DecodeBox/pull/233))
- **strip-comments:** preserve comment markers in strings ([`91d086a`](https://github.com/OWASP/DecodeBox/commit/91d086af37ae11b72f4d047259a38ca4813bd9d2))
- **test:** isolate Vite caches and serialize browser regressions ([#186](https://github.com/OWASP/DecodeBox/pull/186)) ([`85056e5`](https://github.com/OWASP/DecodeBox/commit/85056e59f420034ca5589d2b6c4bd77fc92d509b))
- **text:** keep letters like à and Р intact when removing whitespace ([#323](https://github.com/OWASP/DecodeBox/pull/323)) ([`9ee31d4`](https://github.com/OWASP/DecodeBox/commit/9ee31d46b34de9f675ebd38f5b1a1ea0e401b93e))
- **ui:** allow clearing numeric argument inputs without snapping to zero ([`cadf55c`](https://github.com/OWASP/DecodeBox/commit/cadf55c892a7f5b28875512618370d7fc1ac5371), [#170](https://github.com/OWASP/DecodeBox/pull/170))
- **ui:** enter editing mode only on input change in NumberArgInput ([`6d9aece`](https://github.com/OWASP/DecodeBox/commit/6d9aece5326b5cdd42696cc4d3b22aef63c01c8c))
- **ui:** expire previous copy feedback when subsequent copy is pending ([`6f0c2ef`](https://github.com/OWASP/DecodeBox/commit/6f0c2effe299916d1b5ee444c7598a5d66acd1be))
- **ui:** keep dialog headers visible and scroll content in short viewports ([`6896174`](https://github.com/OWASP/DecodeBox/commit/6896174ba091763a18621e67bfdff5ee090e12fe))
- **ui:** preserve short text download names for Unicode output ([`f7cbadb`](https://github.com/OWASP/DecodeBox/commit/f7cbadb2b65d5072257fc29657820f4d50e6f4f7))
- **ui:** restore 4-byte minimum length before matching download signature ([`7676cd6`](https://github.com/OWASP/DecodeBox/commit/7676cd668f662344ef65ddcd9523d4efdf350311))
- **ui:** simplify NumberArgInput blur handler to preserve external updates ([`783385f`](https://github.com/OWASP/DecodeBox/commit/783385fa6a7239a7adce035eff90987b63e6fb2e))
- **ui:** use asBytes consistently in OutputPane preview, download, and byte count ([`56bef14`](https://github.com/OWASP/DecodeBox/commit/56bef144afdc6d80165f90b10ded0a6168e5acab))
- **units:** correct fathom length conversion factor ([`7051cd4`](https://github.com/OWASP/DecodeBox/commit/7051cd4af053eac8105aaee70c3992a305c41166), [#294](https://github.com/OWASP/DecodeBox/pull/294))
- **units:** normalize HSL hue before converting to RGB ([#341](https://github.com/OWASP/DecodeBox/pull/341)) ([`5e339b2`](https://github.com/OWASP/DecodeBox/commit/5e339b20c47339e487076097e4af2937e41edda0))
- **units:** use exact nautical mile and cable factors ([#367](https://github.com/OWASP/DecodeBox/pull/367)) ([`169f740`](https://github.com/OWASP/DecodeBox/commit/169f7408e5fe093d0c9b3f1cb6a6f8bd56b93f9c)), closes [#358](https://github.com/OWASP/DecodeBox/issues/358)
- **units:** validate longitudes in haversine distance ([#370](https://github.com/OWASP/DecodeBox/pull/370)) ([`ff35e96`](https://github.com/OWASP/DecodeBox/commit/ff35e96d3b46df43b8e931f601d57dbad668e067)), closes [#360](https://github.com/OWASP/DecodeBox/issues/360)
- use codeSpan for indicator values in Markdown report ([`bf5c7d3`](https://github.com/OWASP/DecodeBox/commit/bf5c7d39ccfbd15f98f419b1b6903cc5070ff996))
- use exact 1852 / 3600 factor for knots ([#320](https://github.com/OWASP/DecodeBox/pull/320)) ([`ead85b0`](https://github.com/OWASP/DecodeBox/commit/ead85b0a1c71c48ad2a7d1a190cc60410a262081))
- validate document boundary and require 0x00 terminator ([#319](https://github.com/OWASP/DecodeBox/pull/319)) ([`f6bb011`](https://github.com/OWASP/DecodeBox/commit/f6bb0119439476b2940594697e53b08e6932f14b))
- **workbench:** guard Re-wrap against stale recipe output ([#272](https://github.com/OWASP/DecodeBox/pull/272)) ([`e970fd1`](https://github.com/OWASP/DecodeBox/commit/e970fd11e1705ba2a71736bfc64ea9e3d6eb73de))
- **workbench:** match keyboard copy to the Output pane ([#338](https://github.com/OWASP/DecodeBox/pull/338)) ([`df33dd6`](https://github.com/OWASP/DecodeBox/commit/df33dd68b4969c90057091e6297bab275dece9b2))
- **yaml:** keep # lines and blank lines inside block scalars ([#265](https://github.com/OWASP/DecodeBox/pull/265)) ([`d3ca24a`](https://github.com/OWASP/DecodeBox/commit/d3ca24a853ad912f151ac94a337433bae05a7285))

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
