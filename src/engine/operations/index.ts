import type { OperationDef } from '../types';
import { dataFormatOperations } from './dataFormat';
import { compressionOperations } from './compression';
import { cryptoOperations } from './crypto';
import { utilOperations } from './utils';
import { extractorOperations } from './extractors';
import { encodingOperations } from './encodings';
import { cipherOperations } from './ciphers';
import { hashingOperations } from './hashing';
import { symmetricOperations } from './symmetric';
import { textOperations } from './text';
import { networkOperations } from './network';
import { forensicsOperations } from './forensics';
import { structuredOperations } from './structured';
import { dateTimeOperations } from './datetime';
import { fileOperations } from './files';
import { flowOperations } from './flow';
import { arithmeticOperations } from './arithmetic';
import { checksumOperations } from './checksums';
import { digestOperations } from './digests';
import { keccakOperations } from './keccak';
import { blakeOperations } from './blake';
import { numberOperations } from './numbers';
import { alphabetOperations } from './alphabets';
import { wireOperations } from './wire';
import { charsetOperations } from './charsets';
import { casingOperations } from './casing';
import { unitOperations } from './units';
import { compareOperations } from './compare';
import { sequenceOperations } from './sequence';
import { codeTidyOperations } from './codeTidy';
import { binaryFormatOperations } from './binaryFormats';
import { asn1Operations } from './asn1';
import { packetOperations } from './packets';
import { tlsOperations } from './tls';
import { dateTimeFormatOperations } from './datetimeFormat';
import { markupOperations } from './markup';
import { extractTextOperations } from './extractText';
import { archiveOperations } from './archives';
import { classicalOperations } from './classical';
import { blockCipherOperations } from './blockCiphers';
import { streamCipherOperations } from './streamCiphers';
import { legacyCipherOperations } from './legacyCiphers';
import { kdfOperations } from './kdf';
import { passwordHashOperations } from './passwordHashes';
import { moreHashOperations } from './moreHashes';
import { magicOperations } from './magic';
import { yamlOperations } from './yaml';
import { amfOperations } from './amf';
import { avroOperations } from './avro';
import { enigmaOperations } from './enigma';
import { rotorMachineOperations } from './rotorMachines';
import { bombeOperations } from './bombe';
import { otpOperations } from './otp';
import { metadataOperations } from './metadata';
import { jokeOperations } from './jokes';
import { bzip2Operations } from './bzip2';
import { lzmaOperations } from './lzma';
import { xpressOperations } from './xpress';
import { whirlpoolOperations } from './whirlpool';
import { argon2Operations } from './argon2';
import { imageOperations } from './images';
import { publicKeyOperations } from './publicKey';
import { tokenOperations } from './tokens';
import { twofishOperations } from './twofish';
import { binaryInspectOperations } from './binaryInspect';
import { geoOperations } from './geo';
import { primeOperations } from './primes';
import { chartOperations } from './charts';
import { fuzzyHashOperations } from './fuzzyHash';
import { lorenzOperations } from './lorenz';
import { yaraOperations } from './yara';
import { blake3Operations } from './blake3';
import { asconOperations } from './ascon';
import { pgpOperations } from './pgp';
import { gostOperations } from './gost';
import { provideRegistry } from './registryAccess';
import type { Operation } from './types';
import { asBytes, bytesToLatin1, toBytes, tryDecodeUtf8 } from '../core/bytes';
import { JSON_FORMATTERS } from '../core/json';

const READS_TEXT = new Set<string>([
  ...JSON_FORMATTERS,
  'to-upper-case',
  'to-lower-case',
  'swap-case',
  'alternating-caps',
  'get-all-casings',
  'to-case',
  'reverse',
  'escape-unicode',
  'unescape-unicode',
  'escape-string',
  'unescape-string',
  'json-escape',
  'json-unescape',
  'to-html-entity',
  'to-html-entity-all',
  'from-html-entity',
  'to-punycode',
  'to-charcode',
  'unicode-text-format',
  'normalise-unicode',
  'remove-diacritics',
  'escape-smart-characters',
  'to-braille',
  'from-braille',
  'to-nato',
  'to-morse',
  'a1z26-encode',
  'bacon-encode',
  'rot8000',
  'rail-fence-encode',
  'rail-fence-decode',
  'rake',
  'nt-hash',
  'citrix-ctx1-encode',
  'citrix-ctx1-decode',
  'find-replace',
  'filter-lines',
  'count-occurrences',
  'regular-expression',
  'wrap-lines',
  'add-line-numbers',
  'remove-line-numbers',
  'levenshtein-distance',
  'fuzzy-match',
  'to-snake-case',
  'to-camel-case',
  'to-kebab-case',
  'to-case-insensitive-regex',
  'from-case-insensitive-regex',
]);

const READS_TEXT_ONLY = new Set<string>(['lzstring-compress']);
const WRITES_TEXT_ONLY = new Set<string>(['lzstring-decompress', 'from-punycode', 'from-charcode']);

// These match whitespace, so UTF-8 has to be decoded first: its byte A0 is not
// a non-breaking space. A string that is already text stays text.
export const TEXT_EDIT_IDS: ReadonlySet<string> = new Set([
  'remove-whitespace',
  'trim-lines',
  'strip-html',
  'strip-comments',
  'xml-minify',
  'to-table',
]);

const asUtf8 = (text: string): string => bytesToLatin1(toBytes(text));

function fitsInBytes(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 0xff) return false;
  }
  return true;
}

/*
 * Input that is not UTF-8 (a binary layer, or Latin-1 text) reaches the
 * operation as its bytes, so it has to leave as its bytes. Encoding it as
 * UTF-8 on the way out turns every byte above 0x7f into two: invisible on
 * screen, and fatal to whatever decodes it next.
 */
function asTextOperation(op: Operation): Operation {
  const editsText = TEXT_EDIT_IDS.has(op.id);
  const decodeInput = editsText || READS_TEXT.has(op.id) || READS_TEXT_ONLY.has(op.id);
  const encodeOutput = editsText || READS_TEXT.has(op.id) || WRITES_TEXT_ONLY.has(op.id);
  if (!decodeInput && !encodeOutput) return op;
  const preserveBom = editsText || op.id === 'add-line-numbers' || op.id === 'remove-line-numbers';
  const keepInputBom =
    op.id === 'to-charcode' || op.id === 'to-html-entity' || op.id === 'unicode-text-format';
  const run = op.run;
  return {
    ...op,
    run: (input, args, inputIsText) => {
      if (editsText && (inputIsText || !fitsInBytes(input))) return run(input, args);
      const bytes = decodeInput ? asBytes(input) : null;
      const text = bytes ? tryDecodeUtf8(bytes) : null;
      const hasBom = text !== null &&
        bytes?.[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
      const out = run(
        text !== null ? (keepInputBom && hasBom ? '\ufeff' + text : text) : input,
        args,
      );
      if (!encodeOutput) return out;
      // Keep the BOM before the first line, outside the number prefix.
      const keepBom = preserveBom && hasBom;
      const encode = (value: string): string => {
        // Re-encoding unchanged JSON would make detection report an extra layer after JWT Decode.
        if (value === input && JSON_FORMATTERS.has(op.id)) return input;
        if (decodeInput && text === null && fitsInBytes(value)) return value;
        return asUtf8(keepBom ? '\ufeff' + value : value);
      };
      return typeof out === 'string' ? encode(out) : out.then(encode);
    },
  };
}

export const OPERATIONS: Operation[] = [
  ...dataFormatOperations,
  ...compressionOperations,
  ...cryptoOperations,
  ...utilOperations,
  ...extractorOperations,
  ...encodingOperations,
  ...cipherOperations,
  ...hashingOperations,
  ...symmetricOperations,
  ...textOperations,
  ...networkOperations,
  ...forensicsOperations,
  ...structuredOperations,
  ...dateTimeOperations,
  ...fileOperations,
  ...flowOperations,
  ...arithmeticOperations,
  ...checksumOperations,
  ...digestOperations,
  ...keccakOperations,
  ...blakeOperations,
  ...numberOperations,
  ...alphabetOperations,
  ...wireOperations,
  ...charsetOperations,
  ...casingOperations,
  ...unitOperations,
  ...compareOperations,
  ...sequenceOperations,
  ...codeTidyOperations,
  ...binaryFormatOperations,
  ...asn1Operations,
  ...packetOperations,
  ...tlsOperations,
  ...dateTimeFormatOperations,
  ...markupOperations,
  ...extractTextOperations,
  ...archiveOperations,
  ...classicalOperations,
  ...blockCipherOperations,
  ...streamCipherOperations,
  ...legacyCipherOperations,
  ...kdfOperations,
  ...passwordHashOperations,
  ...moreHashOperations,
  ...magicOperations,
  ...yamlOperations,
  ...amfOperations,
  ...avroOperations,
  ...enigmaOperations,
  ...rotorMachineOperations,
  ...bombeOperations,
  ...otpOperations,
  ...metadataOperations,
  ...jokeOperations,
  ...bzip2Operations,
  ...lzmaOperations,
  ...xpressOperations,
  ...whirlpoolOperations,
  ...argon2Operations,
  ...imageOperations,
  ...publicKeyOperations,
  ...tokenOperations,
  ...twofishOperations,
  ...binaryInspectOperations,
  ...geoOperations,
  ...primeOperations,
  ...chartOperations,
  ...fuzzyHashOperations,
  ...lorenzOperations,
  ...yaraOperations,
  ...blake3Operations,
  ...asconOperations,
  ...pgpOperations,
  ...gostOperations,
].map(asTextOperation);

const BY_ID = new Map(OPERATIONS.map((op) => [op.id, op]));

export const TEXT_INPUT_OPERATION_IDS: ReadonlySet<string> = new Set([...READS_TEXT, ...READS_TEXT_ONLY]);
export const TEXT_OPERATION_IDS: ReadonlySet<string> = new Set([...TEXT_INPUT_OPERATION_IDS, ...WRITES_TEXT_ONLY]);

export function getOperation(id: string): Operation | undefined {
  return BY_ID.get(id);
}

export const DETECTABLE: Operation[] = OPERATIONS.filter((op) => op.detection).sort((a, b) => {
  const specificity = (op: Operation) =>
    (op.detection?.magic ? 3 : 0) + (op.detection?.pattern ? 1 : 0);
  return specificity(b) - specificity(a);
});

provideRegistry((id) => BY_ID.get(id), DETECTABLE);

export { CATEGORY_ORDER } from './categories';

export function publicDefinition({ id, name, category, description, aliases, args, isFlowControl, codec }: Operation): OperationDef {
  return {
    id, name, category, description,
    aliases: [...aliases],
    ...(isFlowControl ? { isFlowControl } : {}),
    ...(codec && {
      codec: {
        ...codec,
        directions: [...codec.directions],
      },
    }),
    args: args.map(a => ({
      ...a,
      ...(a.options && { options: [...a.options] }),
      ...(a.optionLabels && { optionLabels: { ...a.optionLabels } }),
      ...(a.toggleValues && { toggleValues: [...a.toggleValues] }),
      ...(a.visibleWhen && { visibleWhen: { ...a.visibleWhen } }),
    })),
  };
}

export function publicDefinitions(): OperationDef[] {
  return OPERATIONS.map(publicDefinition);
}
