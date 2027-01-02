import { runtime } from '../runtime';
import { checkSize } from '../runtime/limits';
import { OperationError } from '../types';
import { asBytes, bytesToLatin1 } from '../core/bytes';
import { DELIMITER_OPTIONS, delimiterFor, splitOnAnyDelimiter } from '../core/delimiters';
import { arg, type Operation } from './types';



const B85_ALPHABETS: Record<string, string> = {
  'Ascii85 (standard)':
    '!"#$%&' + String.fromCharCode(39) +
    '()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[' +
    String.fromCharCode(92) + ']^_`abcdefghijklmnopqrstu',
  Z85: '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#',
  'RFC 1924 (IPv6)':
    '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&()*+-;<=>?@^_`{|}~',
};

const B85_DEFAULT = 'Ascii85 (standard)';
const B85_OPTIONS = Object.keys(B85_ALPHABETS);

function base85Alphabet(name: string): string {
  return B85_ALPHABETS[name] ?? B85_ALPHABETS[B85_DEFAULT]!;
}

function toBase85(bytes: Uint8Array, delimited: boolean, alphabet: string): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 4) {
    const chunk = bytes.subarray(i, i + 4);
    const padding = 4 - chunk.length;
    let value = 0;
    for (let j = 0; j < 4; j++) value = value * 256 + (chunk[j] ?? 0);

    if (value === 0 && padding === 0 && alphabet === B85_ALPHABETS[B85_DEFAULT]) {
      out += 'z';
      continue;
    }

    const group: string[] = [];
    for (let j = 0; j < 5; j++) {
      group.unshift(alphabet[value % 85] as string);
      value = Math.floor(value / 85);
    }
    out += group.join('').slice(0, 5 - padding);
  }
  return delimited ? `<~${out}~>` : out;
}

function fromBase85(text: string, alphabet: string): Uint8Array {
  const cleaned = text.replace(/^<~/, '').replace(/~>$/, '').replace(/\s/g, '');
  const out: number[] = [];
  let group: number[] = [];
  const standard = alphabet === B85_ALPHABETS[B85_DEFAULT];

  for (const char of cleaned) {
    if (standard && char === 'z' && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    const code = alphabet.indexOf(char);
    if (code < 0) throw new OperationError(`'${char}' is not a Base85 character.`);
    group.push(code);

    if (group.length === 5) {
      let value = 0;
      for (const digit of group) value = value * 85 + digit;
      if (value > 0xffffffff) throw new OperationError('Base85 group is out of range.');
      out.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
      group = [];
    }
  }

  if (group.length > 0) {
    const padding = 5 - group.length;
    for (let i = 0; i < padding; i++) group.push(84);
    let value = 0;
    for (const digit of group) value = value * 85 + digit;
    if (value > 0xffffffff) throw new OperationError('Base85 group is out of range.');
    const bytes = [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
    out.push(...bytes.slice(0, 4 - padding));
  }

  return new Uint8Array(out);
}


const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

function toBase45(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      let value = bytes[i]! * 256 + bytes[i + 1]!;
      const c = value % 45;
      value = (value - c) / 45;
      const d = value % 45;
      const e = (value - d) / 45;
      out += B45[c]! + B45[d]! + B45[e]!;
    } else {
      const value = bytes[i]!;
      out += B45[value % 45]! + B45[Math.floor(value / 45)]!;
    }
  }
  return out;
}

// A space is digit 36 in Base45, so only line breaks and tabs can go.
const trimBase45 = (text: string): string => text.replace(/^[\t\r\n]+|[\t\r\n]+$/g, '');

function fromBase45(text: string): Uint8Array {
  const cleaned = trimBase45(text).toUpperCase();
  const digits = Array.from(cleaned, (char) => {
    const index = B45.indexOf(char);
    if (index === -1) throw new OperationError(`'${char}' is not a Base45 character.`);
    return index;
  });

  const out: number[] = [];
  for (let i = 0; i < digits.length; i += 3) {
    if (i + 2 < digits.length) {
      const value = digits[i]! + digits[i + 1]! * 45 + digits[i + 2]! * 45 * 45;
      if (value > 0xffff) throw new OperationError('Base45 group is out of range.');
      out.push(value >> 8, value & 0xff);
    } else if (i + 1 < digits.length) {
      const value = digits[i]! + digits[i + 1]! * 45;
      if (value > 0xff) throw new OperationError('Base45 group is out of range.');
      out.push(value);
    } else {
      throw new OperationError('Base45 input has a trailing incomplete group.');
    }
  }
  return new Uint8Array(out);
}


const B62_ALPHABETS: Record<string, string> = {
  '0-9A-Za-z': '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  '0-9a-zA-Z': '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ',
  'A-Za-z0-9': 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  'a-zA-Z0-9': 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
};

const B62_DEFAULT = '0-9A-Za-z';
const B62_OPTIONS = Object.keys(B62_ALPHABETS);

function base62Alphabet(name: string): string {
  return B62_ALPHABETS[name] ?? B62_ALPHABETS[B62_DEFAULT]!;
}

/*
 * A base change sees only the number, and a number has no leading zeros, so
 * Base62 sets them aside the way Base58 does: one zero digit per zero byte.
 */
function leadingCount(values: number[], value: number): number {
  let count = 0;
  while (count < values.length && values[count] === value) count++;
  return count;
}

/*
 * Base62 treats the input as one large number. Changing its base one digit at a
 * time costs time quadratic in the length, which froze the tab on 50 KB. Here
 * the number is split in halves by powers of 62 (and joined from halves when
 * decoding), so the heavy work is a few large BigInt divisions and
 * multiplications instead of millions of small steps.
 *
 * B62_POWERS[i] is 62^(8 * 2^i). A block of eight digits stays below 2^53, so
 * the smallest blocks are converted with ordinary numbers.
 */
const B62_BLOCK = 8;
const B62_POWERS: bigint[] = [62n ** 8n];

function base62Power(level: number): bigint {
  while (B62_POWERS.length <= level) {
    const last = B62_POWERS[B62_POWERS.length - 1]!;
    B62_POWERS.push(last * last);
  }
  return B62_POWERS[level]!;
}

const HEX_BYTES = Array.from({ length: 256 }, (_, b) => b.toString(16).padStart(2, '0'));

function bytesToBase62Digits(bytes: number[]): number[] {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 4096) {
    hex += bytes.slice(i, i + 4096).map((b) => HEX_BYTES[b]).join('');
  }
  const value = BigInt('0x' + hex);

  let level = 0;
  while (base62Power(level) <= value) level++;

  const out: number[] = [];
  // Writes a value below 62^(8 * 2^level), padded to its full width unless it
  // is the leading part of the number.
  const write = (part: bigint, at: number, padded: boolean): void => {
    if (at === 0) {
      let small = Number(part);
      const block: number[] = [];
      while (small > 0) {
        block.push(small % 62);
        small = Math.floor(small / 62);
      }
      if (padded) while (block.length < B62_BLOCK) block.push(0);
      for (let i = block.length - 1; i >= 0; i--) out.push(block[i]!);
      return;
    }
    const half = base62Power(at - 1);
    const high = part / half;
    const low = part - high * half;
    if (padded || high > 0n) {
      write(high, at - 1, padded);
      write(low, at - 1, true);
    } else {
      write(low, at - 1, false);
    }
  };
  write(value, level, false);
  return out;
}

function base62DigitsToBytes(digits: number[]): number[] {
  let level = 0;
  while (B62_BLOCK * 2 ** level < digits.length) level++;

  // Reads the block of B62_BLOCK * 2^at digits that ends just before `end`.
  const read = (end: number, at: number): bigint => {
    if (at === 0) {
      let small = 0;
      for (let i = Math.max(0, end - B62_BLOCK); i < end; i++) small = small * 62 + digits[i]!;
      return BigInt(small);
    }
    const size = B62_BLOCK * 2 ** (at - 1);
    const low = read(end, at - 1);
    if (end - size <= 0) return low;
    return read(end - size, at - 1) * base62Power(at - 1) + low;
  };

  let hex = read(digits.length, level).toString(16);
  if (hex.length % 2 === 1) hex = '0' + hex;
  const out = new Array<number>(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}


const MORSE_SEPARATORS: Record<string, string> = {
  Space: ' ',
  Comma: ',',
  'Semi-colon': ';',
  'Line feed': '\n',
  'New line': '\n',
  'Forward slash': ' / ',
  Backslash: ' \\ ',
};

const MORSE_SYMBOLS: Record<string, [string, string]> = {
  'Dash/Dot': ['-', '.'],
  'Dot/Dash': ['.', '-'],
  'Underscore/Full stop': ['_', '.'],
  'Long/Short': ['Long', 'Short'],
};

const MORSE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
  I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
  Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..', '0': '-----', '1': '.----', '2': '..---', '3': '...--',
  '4': '....-', '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--',
  '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...',
  ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-',
  '"': '.-..-.', '@': '.--.-.',
};

const MORSE_REVERSE: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE).map(([letter, code]) => [code, letter]),
);


function toQuotedPrintable(text: string, width = 76): string {
  const bytes = asBytes(text);
  let out = '';
  let lineLength = 0;
  const usable = Math.max(4, width) - 1;
  const hex = (byte: number) => `=${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  const tokens = Array.from(bytes, (byte) =>
    (byte >= 33 && byte <= 60) || (byte >= 62 && byte <= 126) || byte === 32 || byte === 9
      ? String.fromCharCode(byte)
      : hex(byte),
  );

  for (let i = 0; i < tokens.length; i++) {
    let encoded = tokens[i] as string;
    // RFC 2045 §5.1 rule 3: trailing whitespace on an encoded line must be
    // encoded, otherwise a transport agent may strip it.
    if (
      (encoded === ' ' || encoded === '\t') &&
      (i === tokens.length - 1 ||
        lineLength + encoded.length + (tokens[i + 1] as string).length > usable)
    ) {
      encoded = hex(bytes[i] as number);
    }

    if (lineLength + encoded.length > usable) {
      out += '=\r\n';
      lineLength = 0;
    }
    out += encoded;
    lineLength += encoded.length;
  }
  return out;
}

function fromQuotedPrintable(text: string): Uint8Array {
  const joined = text.replace(/=(\r\n|\n|\r)/g, '');
  const out: number[] = [];
  for (let i = 0; i < joined.length; i++) {
    if (joined[i] === '=' && i + 2 < joined.length) {
      const hex = joined.slice(i + 1, i + 3);
      if (!/^[0-9a-fA-F]{2}$/.test(hex)) {
        throw new OperationError(`'=${hex}' is not a valid quoted-printable escape.`);
      }
      out.push(parseInt(hex, 16));
      i += 2;
    } else if (joined[i] === '=') {
      throw new OperationError(`'=${joined.slice(i + 1)}' is not a valid quoted-printable escape.`);
    } else {
      out.push(joined.charCodeAt(i) & 0xff);
    }
  }
  return new Uint8Array(out);
}


function toUuencode(bytes: Uint8Array, name: string): string {
  const lines: string[] = [`begin 644 ${name}`];
  for (let i = 0; i < bytes.length; i += 45) {
    const chunk = bytes.subarray(i, i + 45);
    let line = String.fromCharCode(chunk.length + 32);
    for (let j = 0; j < chunk.length; j += 3) {
      const a = chunk[j] ?? 0;
      const b = chunk[j + 1] ?? 0;
      const c = chunk[j + 2] ?? 0;
      const triple = (a << 16) | (b << 8) | c;
      for (let k = 3; k >= 0; k--) {
        const value = (triple >> (k * 6)) & 0x3f;
        line += String.fromCharCode(value === 0 ? 96 : value + 32);
      }
    }
    lines.push(line);
  }
  lines.push('`', 'end');
  return lines.join('\n');
}

function fromUuencode(text: string): Uint8Array {
  const out: number[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.length === 0 || /^(begin|end)\b/.test(line) || line === '`') continue;
    const length = (line.charCodeAt(0) - 32) & 0x3f;
    if (length === 0) continue;
    checkSize(out.length + length);

    const decoded: number[] = [];
    // Missing trailing characters read as zero: encoders that write a space for zero
    // lose them whenever trailing whitespace is stripped.
    for (let i = 1; decoded.length < length; i += 4) {
      const values = [0, 1, 2, 3].map((k) => ((line.charCodeAt(i + k) || 96) - 32) & 0x3f);
      const triple = (values[0]! << 18) | (values[1]! << 12) | (values[2]! << 6) | values[3]!;
      decoded.push((triple >> 16) & 0xff, (triple >> 8) & 0xff, triple & 0xff);
    }
    out.push(...decoded.slice(0, length));
  }
  return new Uint8Array(out);
}


const PUNY_BASE = 36;
const PUNY_TMIN = 1;
const PUNY_TMAX = 26;
const PUNY_SKEW = 38;
const PUNY_DAMP = 700;
const PUNY_INITIAL_BIAS = 72;
const PUNY_INITIAL_N = 128;

function adaptBias(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / PUNY_DAMP) : delta >> 1;
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > ((PUNY_BASE - PUNY_TMIN) * PUNY_TMAX) >> 1) {
    d = Math.floor(d / (PUNY_BASE - PUNY_TMIN));
    k += PUNY_BASE;
  }
  return k + Math.floor(((PUNY_BASE - PUNY_TMIN + 1) * d) / (d + PUNY_SKEW));
}

function decodePunycodeLabel(label: string): string {
  const delimiter = label.lastIndexOf('-');
  const basic = delimiter > 0 ? label.slice(0, delimiter) : '';
  const encoded = delimiter > 0 ? label.slice(delimiter + 1) : label;

  const output = Array.from(basic);
  let n = PUNY_INITIAL_N;
  let bias = PUNY_INITIAL_BIAS;
  let i = 0;
  let index = 0;

  while (index < encoded.length) {
    const previous = i;
    let w = 1;

    for (let k = PUNY_BASE; ; k += PUNY_BASE) {
      if (index >= encoded.length) throw new OperationError('Punycode input ends mid-sequence.');
      const char = encoded.charCodeAt(index++);
      const digit =
        char >= 48 && char <= 57
          ? char - 22
          : char >= 65 && char <= 90
            ? char - 65
            : char >= 97 && char <= 122
              ? char - 97
              : PUNY_BASE;
      if (digit >= PUNY_BASE) throw new OperationError('Punycode contains a non-basic digit.');

      i += digit * w;
      const t = k <= bias ? PUNY_TMIN : k >= bias + PUNY_TMAX ? PUNY_TMAX : k - bias;
      if (digit < t) break;
      w *= PUNY_BASE - t;
    }

    bias = adaptBias(i - previous, output.length + 1, previous === 0);
    n += Math.floor(i / (output.length + 1));
    i %= output.length + 1;
    output.splice(i, 0, String.fromCodePoint(n));
    i++;
  }

  return output.join('');
}

function decodePunycode(domain: string): string {
  return domain
    .split('.')
    .map((label) =>
      label.toLowerCase().startsWith('xn--') ? decodePunycodeLabel(label.slice(4)) : label,
    )
    .join('.');
}


const CHARCODE_PATTERNS: Record<number, RegExp> = {
  2: /^[+-]?[01]+$/,
  8: /^[+-]?[0-7]+$/,
  10: /^[+-]?\d+$/,
  16: /^[+-]?(?:0x)?[0-9a-f]+$/i,
};

const NATO: Record<string, string> = {
  a: 'Alfa', b: 'Bravo', c: 'Charlie', d: 'Delta', e: 'Echo', f: 'Foxtrot', g: 'Golf',
  h: 'Hotel', i: 'India', j: 'Juliett', k: 'Kilo', l: 'Lima', m: 'Mike', n: 'November',
  o: 'Oscar', p: 'Papa', q: 'Quebec', r: 'Romeo', s: 'Sierra', t: 'Tango', u: 'Uniform',
  v: 'Victor', w: 'Whiskey', x: 'X-ray', y: 'Yankee', z: 'Zulu',
  '0': 'Zero', '1': 'One', '2': 'Two', '3': 'Three', '4': 'Four',
  '5': 'Five', '6': 'Six', '7': 'Seven', '8': 'Eight', '9': 'Nine',
};

export const encodingOperations: Operation[] = [
  {
    id: 'to-base85',
    name: 'To Base85',
    category: 'Data format',
    description: 'Encodes data as Ascii85, the alphabet used by PostScript and PDF.',
    codec: { directions: ['encode'] },
    aliases: ['ascii85', 'base85 encode', 'a85'],
    args: [
      { name: 'Alphabet', type: 'option', value: B85_DEFAULT, options: B85_OPTIONS },
      { name: 'Include delimiters', type: 'boolean', value: false },
    ],
    run: (input, args) =>
      toBase85(
        asBytes(input),
        arg(args, 'Include delimiters', false),
        base85Alphabet(String(arg(args, 'Alphabet', B85_DEFAULT))),
      ),
  },
  {
    id: 'from-base85',
    name: 'From Base85',
    category: 'Data format',
    description: 'Decodes Ascii85-encoded data.',
    codec: { directions: ['decode'] },
    aliases: ['ascii85 decode', 'base85 decode', 'a85 decode'],
    args: [{ name: 'Alphabet', type: 'option', value: B85_DEFAULT, options: B85_OPTIONS }],
    run: (input, args) =>
      bytesToLatin1(fromBase85(input, base85Alphabet(String(arg(args, 'Alphabet', B85_DEFAULT))))),
    detection: {
      formatName: 'Base85',
      pattern: /^(<~)?[\x21-\x75\s]{16,}(~>)?$/,
      entropy: [3.5, 6.4],
      minLength: 16,
    },
  },
  {
    id: 'to-base45',
    name: 'To Base45',
    category: 'Data format',
    description: 'Encodes data as Base45 (RFC 9285), used by EU digital COVID certificates.',
    codec: { directions: ['encode'] },
    aliases: ['base45 encode', 'b45'],
    args: [],
    run: (input) => toBase45(asBytes(input)),
  },
  {
    id: 'from-base45',
    name: 'From Base45',
    category: 'Data format',
    description: 'Decodes Base45-encoded data (RFC 9285).',
    codec: { directions: ['decode'] },
    aliases: ['base45 decode'],
    args: [],
    run: (input) => bytesToLatin1(fromBase45(input)),
    detection: {
      formatName: 'Base45',
      pattern: /^[0-9A-Z $%*+\-./:]+$/,
      minLength: 8,
      test: (text) => {
        /*
         * Base45 packs two bytes into three characters and a leftover byte
         * into two, so the length modulo three is never one. That is a real
         * constraint rather than a guess, and it is most of what separates
         * this from an upper-case sentence.
         */
        const cleaned = trimBase45(text);
        if (cleaned.length % 3 === 1) return null;
        return {
          label: `${cleaned.length} characters, a length Base45 can produce`,
          detail:
            'Base45 writes two bytes as three characters and a final odd byte as two, so its ' +
            'length is never one more than a multiple of three. This one is not.',
        };
      },
    },
  },
  {
    id: 'to-base62',
    name: 'To Base62',
    category: 'Data format',
    description: 'Encodes data as Base62, common in short identifiers and URL shorteners.',
    codec: { directions: ['encode'] },
    aliases: ['base62 encode', 'b62'],
    args: [{ name: 'Alphabet', type: 'option', value: B62_DEFAULT, options: B62_OPTIONS }],
    run: (input, args) => {
      const alphabet = base62Alphabet(String(arg(args, 'Alphabet', B62_DEFAULT)));
      const bytes = Array.from(asBytes(input));
      if (bytes.length === 0) return '';
      const zeros = leadingCount(bytes, 0);
      const rest = bytes.slice(zeros);
      const digits = rest.length > 0 ? bytesToBase62Digits(rest) : [];
      return alphabet[0]!.repeat(zeros) + digits.map((d) => alphabet[d]!).join('');
    },
  },
  {
    id: 'from-base62',
    name: 'From Base62',
    category: 'Data format',
    description: 'Decodes Base62-encoded data.',
    codec: { directions: ['decode'] },
    aliases: ['base62 decode'],
    args: [{ name: 'Alphabet', type: 'option', value: B62_DEFAULT, options: B62_OPTIONS }],
    run: (input, args) => {
      const alphabet = base62Alphabet(String(arg(args, 'Alphabet', B62_DEFAULT)));
      const cleaned = input.trim();
      if (cleaned.length === 0) return '';
      const digits = Array.from(cleaned, (char) => {
        const index = alphabet.indexOf(char);
        if (index === -1) throw new OperationError(`'${char}' is not a Base62 character.`);
        return index;
      });
      const zeros = leadingCount(digits, 0);
      const rest = digits.slice(zeros);
      const bytes = rest.length > 0 ? base62DigitsToBytes(rest) : [];
      return bytesToLatin1(new Uint8Array([...new Array<number>(zeros).fill(0), ...bytes]));
    },
  },
  {
    id: 'to-octal',
    name: 'To Octal',
    category: 'Data format',
    description: 'Converts data to octal byte values.',
    codec: { directions: ['encode'] },
    aliases: ['octal encode', 'base 8'],
    args: [
      { name: 'Delimiter', type: 'option', value: 'Space', options: DELIMITER_OPTIONS },
      {
        name: 'Pad to three digits',
        type: 'boolean',
        value: false,
        hint: 'Writes 007 rather than 7, which is what \nnn escapes in C need.',
      },
    ],
    run: (input, args) => {
      const pad = Boolean(arg(args, 'Pad to three digits', false));
      return Array.from(asBytes(input))
        .map((b) => (pad ? b.toString(8).padStart(3, '0') : b.toString(8)))
        .join(delimiterFor(String(arg(args, 'Delimiter', 'Space'))));
    },
  },
  {
    id: 'from-octal',
    name: 'From Octal',
    category: 'Data format',
    description: 'Converts octal byte values back to data.',
    codec: { directions: ['decode'] },
    aliases: ['octal decode'],
    args: [],
    run: (input) => {
      const parts = splitOnAnyDelimiter(input);
      const bytes = parts.map((part) => {
        if (!/^[0-7]+$/.test(part)) throw new OperationError(`'${part}' is not octal.`);
        const value = parseInt(part, 8);
        if (value > 255) throw new OperationError(`'${part}' is larger than one byte.`);
        return value;
      });
      return bytesToLatin1(new Uint8Array(bytes));
    },
    detection: {
      formatName: 'Octal',
      pattern: /^[0-7]{1,3}([\s,]+[0-7]{1,3}){3,}$/,
      minLength: 8,
    },
  },
  {
    id: 'to-charcode',
    name: 'To Charcode',
    category: 'Data format',
    description: 'Converts each character to its numeric code point.',
    codec: { directions: ['encode'] },
    aliases: ['charcode encode', 'ord', 'code points'],
    args: [{ name: 'Base', type: 'option', value: '16', options: ['16', '10', '8', '2'] }],
    run: (input, args) => {
      const base = Number(arg(args, 'Base', '16'));
      return Array.from(input)
        .map((char) => (char.codePointAt(0) ?? 0).toString(base))
        .join(' ');
    },
  },
  {
    id: 'from-charcode',
    name: 'From Charcode',
    category: 'Data format',
    description: 'Converts numeric code points back to characters.',
    codec: { directions: ['decode'] },
    aliases: ['charcode decode', 'chr'],
    args: [{ name: 'Base', type: 'option', value: '16', options: ['16', '10', '8', '2'] }],
    run: (input, args) => {
      const base = Number(arg(args, 'Base', '16'));
      const pattern = CHARCODE_PATTERNS[base];
      return input
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((part) => {
          if (!pattern?.test(part)) throw new OperationError(`'${part}' is not base-${base}.`);
          const code = parseInt(part, base);
          if (code < 0 || code > 0x10ffff) {
            throw new OperationError(
              `'${part}' is ${code} in base-${base}, past the highest code point (0x10FFFF).`,
            );
          }
          return String.fromCodePoint(code);
        })
        .join('');
    },
  },
  {
    id: 'to-quoted-printable',
    name: 'To Quoted Printable',
    category: 'Data format',
    description: 'Encodes data as quoted-printable, the MIME transfer encoding for mostly-text.',
    codec: { directions: ['encode'] },
    aliases: ['qp encode', 'quoted printable encode', 'mime'],
    args: [
      {
        name: 'Line length',
        type: 'number',
        value: 76,
        min: 4,
        max: 998,
        hint: 'RFC 2045 says 76. Some mail gateways want shorter; 998 is the hard limit for a line.',
      },
    ],
    run: (input, args) => toQuotedPrintable(input, Number(arg(args, 'Line length', 76))),
  },
  {
    id: 'from-quoted-printable',
    name: 'From Quoted Printable',
    category: 'Data format',
    description: 'Decodes quoted-printable data.',
    codec: { directions: ['decode'] },
    aliases: ['qp decode', 'quoted printable decode'],
    args: [],
    run: (input) => bytesToLatin1(fromQuotedPrintable(input)),
    detection: {
      formatName: 'Quoted printable',
      pattern: /=[0-9A-F]{2}/,
      minLength: 6,
    },
  },
  {
    id: 'to-punycode',
    name: 'To Punycode',
    category: 'Data format',
    description: 'Converts an internationalised domain name to its ASCII (xn--) form.',
    codec: { directions: ['encode'] },
    aliases: ['punycode encode', 'idn', 'idna'],
    args: [],
    run: (input) => {
      try {
        return runtime.parseUrl(`http://${input.trim()}`).hostname;
      } catch {
        throw new OperationError('Input is not a domain name.');
      }
    },
  },
  {
    id: 'from-punycode',
    name: 'From Punycode',
    category: 'Data format',
    description: 'Converts an xn-- domain name back to Unicode.',
    codec: { directions: ['decode'] },
    aliases: ['punycode decode', 'idn decode'],
    args: [],
    run: (input) => {
      const trimmed = input.trim();
      if (!/xn--/i.test(trimmed)) throw new OperationError('No punycode labels found.');
      return decodePunycode(trimmed);
    },
    detection: {
      formatName: 'Punycode',
      pattern: /(^|\.)xn--[a-z0-9-]+/i,
      minLength: 8,
    },
  },
  {
    id: 'to-morse',
    name: 'To Morse Code',
    category: 'Data format',
    description: 'Converts text to Morse code.',
    codec: { directions: ['encode'] },
    aliases: ['morse encode', 'morse code'],
    args: [
      {
        name: 'Letter delimiter',
        type: 'option',
        value: 'Space',
        options: ['Space', 'Comma', 'Semi-colon'],
      },
      {
        name: 'Word delimiter',
        type: 'option',
        value: 'Forward slash',
        options: ['Forward slash', 'Line feed', 'Backslash'],
      },
      {
        name: 'Format',
        type: 'option',
        value: 'Dash/Dot',
        options: ['Dash/Dot', 'Dot/Dash', 'Underscore/Full stop', 'Long/Short'],
        hint: 'Which characters stand for the two symbols. Puzzles use all four.',
      },
    ],
    run: (input, args) => {
      const letter = MORSE_SEPARATORS[String(arg(args, 'Letter delimiter', 'Space'))] ?? ' ';
      const word = MORSE_SEPARATORS[String(arg(args, 'Word delimiter', 'Forward slash'))] ?? ' / ';
      const [dash, dot] = MORSE_SYMBOLS[String(arg(args, 'Format', 'Dash/Dot'))] ?? ['-', '.'];

      return input
        .toUpperCase()
        .split(/\s+/)
        .map((token) =>
          Array.from(token)
            .map((char) => MORSE[char] ?? '')
            .filter(Boolean)
            .map((code) =>
              Array.from(code, (symbol) => (symbol === '-' ? dash! : dot!)).join(''),
            )
            .join(letter),
        )
        .filter(Boolean)
        .join(word);
    },
  },
  {
    id: 'from-morse',
    name: 'From Morse Code',
    category: 'Data format',
    description: 'Converts Morse code back to text.',
    codec: { directions: ['decode'] },
    aliases: ['morse decode'],
    args: [
      {
        name: 'Symbols',
        type: 'option',
        value: 'Dash is long',
        options: ['Dash is long', 'Dot is long'],
        hint: 'Standard Morse has the dash as the long symbol. Some puzzles invert it.',
      },
    ],
    run: (input, args) => {
      const inverted = arg(args, 'Symbols', 'Dash is long') === 'Dot is long';
      const normalised = input
        .trim()
        .replace(/Long/g, '-')
        .replace(/Short/g, '.')
        .replace(/[_]/g, '-')
        .replace(/[,;]/g, ' ')
        .replace(/\s*\\\s*/g, ' / ')
        .replace(/\s*\/\s*/g, ' / ')
        .replace(/\n+/g, ' / ')
        .replace(/[-.]/g, (symbol) => (inverted ? (symbol === '-' ? '.' : '-') : symbol));
      return normalised
        .split(' / ')
        .map((word) =>
          word
            .split(/\s+/)
            .filter(Boolean)
            .map((code) => {
              const letter = MORSE_REVERSE[code];
              if (!letter) throw new OperationError(`'${code}' is not a Morse sequence.`);
              return letter;
            })
            .join(''),
        )
        .join(' ');
    },
    detection: {
      formatName: 'Morse code',
      pattern: /^[.\-_/\s]{8,}$/,
      minLength: 8,
    },
  },
  {
    id: 'rot47',
    name: 'ROT47',
    category: 'Encryption / Encoding',
    description: 'Rotates every printable ASCII character 47 places. Its own inverse.',
    aliases: ['rot 47'],
    args: [],
    run: (input) =>
      Array.from(input)
        .map((char) => {
          const code = char.charCodeAt(0);
          return code >= 33 && code <= 126
            ? String.fromCharCode(33 + ((code - 33 + 47) % 94))
            : char;
        })
        .join(''),
  },
  {
    id: 'to-uuencode',
    name: 'To UUEncode',
    category: 'Data format',
    description: 'Encodes data with the classic Unix uuencode format.',
    codec: { directions: ['encode'] },
    aliases: ['uuencode', 'uue'],
    args: [{ name: 'Filename', type: 'string', value: 'file' }],
    run: (input, args) => toUuencode(asBytes(input), String(arg(args, 'Filename', 'file'))),
  },
  {
    id: 'from-uuencode',
    name: 'From UUEncode',
    category: 'Data format',
    description: 'Decodes uuencoded data.',
    codec: { directions: ['decode'] },
    aliases: ['uudecode', 'uue decode'],
    args: [],
    run: (input) => bytesToLatin1(fromUuencode(input)),
    detection: {
      formatName: 'UUEncode',
      pattern: /^begin \d{3} \S+/m,
      minLength: 16,
    },
  },
  {
    id: 'normalise-unicode',
    name: 'Normalise Unicode',
    category: 'Data format',
    description: 'Applies a Unicode normalisation form, which can unmask homoglyph tricks.',
    aliases: ['nfc', 'nfd', 'nfkc', 'nfkd', 'unicode normalise'],
    args: [{ name: 'Form', type: 'option', value: 'NFC', options: ['NFC', 'NFD', 'NFKC', 'NFKD'] }],
    run: (input, args) =>
      input.normalize(String(arg(args, 'Form', 'NFC')) as 'NFC' | 'NFD' | 'NFKC' | 'NFKD'),
  },
  {
    id: 'remove-diacritics',
    name: 'Remove diacritics',
    category: 'Utils',
    description: 'Strips accents, leaving the base letters.',
    aliases: ['strip accents', 'deaccent', 'unaccent'],
    args: [],
    run: (input) => input.normalize('NFD').replace(/[̀-ͯ]/g, ''),
  },
  {
    id: 'to-nato',
    name: 'To NATO alphabet',
    category: 'Data format',
    description: 'Spells the input out in the NATO phonetic alphabet.',
    codec: { directions: ['encode'] },
    aliases: ['phonetic alphabet', 'nato'],
    args: [
      {
        name: 'Delimiter',
        type: 'option',
        value: 'Space',
        options: ['Space', 'Line feed', 'Comma', 'Hyphen'],
      },
      {
        name: 'Case',
        type: 'option',
        value: 'Capitalised',
        options: ['Capitalised', 'Upper case', 'Lower case'],
        hint: 'Radio procedure writes them capitalised; a phonetic spelling read aloud often uses caps.',
      },
    ],
    run: (input, args) => {
      const between =
        { Space: ' ', 'Line feed': '\n', Comma: ', ', Hyphen: '-' }[
          String(arg(args, 'Delimiter', 'Space'))
        ] ?? ' ';
      const casing = String(arg(args, 'Case', 'Capitalised'));
      const cased = (word: string) =>
        casing === 'Upper case'
          ? word.toUpperCase()
          : casing === 'Lower case'
            ? word.toLowerCase()
            : word;
      return Array.from(input.toLowerCase())
        .map((char) => NATO[char] ?? (char === ' ' ? '' : char))
        .filter(Boolean)
        .map(cased)
        .join(between);
    },
  },
  {
    id: 'to-html-entity-all',
    name: 'To HTML Entity (all)',
    category: 'Data format',
    description: 'Escapes every character as a numeric HTML entity, not only the special ones.',
    codec: { directions: ['encode'] },
    aliases: ['html encode all', 'entity encode everything'],
    args: [{ name: 'Hexadecimal', type: 'boolean', value: false }],
    run: (input, args) => {
      const hex = arg(args, 'Hexadecimal', false);
      return Array.from(input)
        .map((char) => {
          const code = char.codePointAt(0) ?? 0;
          return hex ? `&#x${code.toString(16)};` : `&#${code};`;
        })
        .join('');
    },
  },
  {
    id: 'to-hex-latin1',
    name: 'To Hex (bytes)',
    category: 'Data format',
    description: 'Hex of the raw bytes, without re-encoding them as UTF-8 first.',
    codec: { directions: ['encode'] },
    aliases: ['raw hex', 'byte hex'],
    args: [
      { name: 'Delimiter', type: 'option', value: 'None', options: DELIMITER_OPTIONS },
      { name: 'Uppercase', type: 'boolean', value: false },
    ],
    run: (input, args) => {
      const upper = Boolean(arg(args, 'Uppercase', false));
      return Array.from(asBytes(input))
        .map((b) => {
          const pair = b.toString(16).padStart(2, '0');
          return upper ? pair.toUpperCase() : pair;
        })
        .join(delimiterFor(String(arg(args, 'Delimiter', 'None'))));
    },
  },
  {
    id: 'swap-endianness',
    name: 'Swap endianness',
    category: 'Data format',
    description: 'Reverses the byte order within fixed-size words.',
    aliases: ['byte swap', 'endian'],
    args: [{ name: 'Word length', type: 'number', value: 4, min: 2, max: 16 }],
    run: (input, args) => {
      const width = Math.max(2, Number(arg(args, 'Word length', 4)));
      const bytes = asBytes(input);
      const out = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i += width) {
        const chunk = bytes.subarray(i, i + width);
        for (let j = 0; j < chunk.length; j++) out[i + j] = chunk[chunk.length - 1 - j]!;
      }
      return bytesToLatin1(out);
    },
  },
];
