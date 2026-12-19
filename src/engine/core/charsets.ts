import { runtime } from '../runtime';

import { OperationError } from '../types';
import { bytesToLatin1 } from './bytes';

interface CharsetDefinition {
  name: string;
  label: string;
  multiByte?: boolean;
  decodeOnly?: boolean;
  identity?: boolean;
}

const DEFINITIONS: CharsetDefinition[] = [
  { name: 'UTF-8', label: 'utf-8' },
  { name: 'UTF-16LE', label: 'utf-16le' },
  { name: 'UTF-16BE', label: 'utf-16be' },
  { name: 'ISO-8859-1 (Latin-1)', label: 'iso-8859-1', identity: true },
  { name: 'ISO-8859-2 (Latin-2)', label: 'iso-8859-2' },
  { name: 'ISO-8859-3 (Latin-3)', label: 'iso-8859-3' },
  { name: 'ISO-8859-4 (Latin-4)', label: 'iso-8859-4' },
  { name: 'ISO-8859-5 (Cyrillic)', label: 'iso-8859-5' },
  { name: 'ISO-8859-6 (Arabic)', label: 'iso-8859-6' },
  { name: 'ISO-8859-7 (Greek)', label: 'iso-8859-7' },
  { name: 'ISO-8859-8 (Hebrew)', label: 'iso-8859-8' },
  { name: 'ISO-8859-10 (Latin-6)', label: 'iso-8859-10' },
  { name: 'ISO-8859-13 (Latin-7)', label: 'iso-8859-13' },
  { name: 'ISO-8859-14 (Latin-8)', label: 'iso-8859-14' },
  { name: 'ISO-8859-15 (Latin-9)', label: 'iso-8859-15' },
  { name: 'ISO-8859-16 (Latin-10)', label: 'iso-8859-16' },
  { name: 'KOI8-R (Russian)', label: 'koi8-r' },
  { name: 'KOI8-U (Ukrainian)', label: 'koi8-u' },
  { name: 'IBM866 (Cyrillic DOS)', label: 'ibm866' },
  { name: 'Macintosh (Roman)', label: 'macintosh' },
  { name: 'Mac Cyrillic', label: 'x-mac-cyrillic' },
  { name: 'Windows-874 (Thai)', label: 'windows-874' },
  { name: 'Windows-1250 (Central European)', label: 'windows-1250' },
  { name: 'Windows-1251 (Cyrillic)', label: 'windows-1251' },
  { name: 'Windows-1252 (Western European)', label: 'windows-1252' },
  { name: 'Windows-1253 (Greek)', label: 'windows-1253' },
  { name: 'Windows-1254 (Turkish)', label: 'windows-1254' },
  { name: 'Windows-1255 (Hebrew)', label: 'windows-1255' },
  { name: 'Windows-1256 (Arabic)', label: 'windows-1256' },
  { name: 'Windows-1257 (Baltic)', label: 'windows-1257' },
  { name: 'Windows-1258 (Vietnamese)', label: 'windows-1258' },
  { name: 'Shift-JIS (Japanese)', label: 'shift_jis', multiByte: true },
  { name: 'EUC-JP (Japanese)', label: 'euc-jp', multiByte: true },
  { name: 'ISO-2022-JP (Japanese)', label: 'iso-2022-jp', multiByte: true, decodeOnly: true },
  { name: 'EUC-KR (Korean)', label: 'euc-kr', multiByte: true },
  { name: 'GBK (Simplified Chinese)', label: 'gbk', multiByte: true },
  { name: 'GB18030 (Simplified Chinese)', label: 'gb18030', multiByte: true },
  { name: 'Big5 (Traditional Chinese)', label: 'big5', multiByte: true },
];

function supported(definition: CharsetDefinition): boolean {
  if (definition.identity) return true;
  try {
    runtime.decoder(definition.label);
    return true;
  } catch {
    return false;
  }
}

const AVAILABLE = DEFINITIONS.filter(supported);
const BY_NAME = new Map(AVAILABLE.map((d) => [d.name, d]));

export const CHARSET_NAMES: string[] = AVAILABLE.map((d) => d.name);

export const ENCODABLE_CHARSET_NAMES: string[] = AVAILABLE.filter((d) => !d.decodeOnly).map(
  (d) => d.name,
);

function definitionFor(name: string): CharsetDefinition {
  const found = BY_NAME.get(name);
  if (!found) throw new OperationError(`'${name}' is not a character set this browser has.`);
  return found;
}

const CP1252_C1 = [
  0x20ac, 0x0081, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021,
  0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008d, 0x017d, 0x008f,
  0x0090, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
  0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x009d, 0x017e, 0x0178,
];

const CP1252_IS_HONEST = (() => {
  try {
    return runtime.decoder('windows-1252').decode(new Uint8Array([0x80])) === '€';
  } catch {
    return false;
  }
})();

function decodeCp1252(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) {
    const code = byte >= 0x80 && byte <= 0x9f ? CP1252_C1[byte - 0x80]! : byte;
    out += String.fromCharCode(code);
  }
  return out;
}

export function decodeCharset(name: string, bytes: Uint8Array): string {
  const definition = definitionFor(name);
  if (definition.identity) return bytesToLatin1(bytes);
  if (definition.label === 'windows-1252' && !CP1252_IS_HONEST) return decodeCp1252(bytes);
  return runtime.decoder(definition.label).decode(bytes);
}


const reverseTables = new Map<string, Map<string, number[]>>();

function reverseTable(definition: CharsetDefinition): Map<string, number[]> {
  const cached = reverseTables.get(definition.label);
  if (cached) return cached;

  const decoder = runtime.decoder(definition.label, { fatal: true });
  const table = new Map<string, number[]>();

  const patched = definition.label === 'windows-1252' && !CP1252_IS_HONEST;

  const single = new Uint8Array(1);
  for (let byte = 0; byte < 256; byte++) {
    single[0] = byte;
    try {
      const char = patched ? decodeCp1252(single) : decoder.decode(single);
      if (!table.has(char)) table.set(char, [byte]);
    } catch {
    }
  }

  if (definition.multiByte) {
    const pair = new Uint8Array(2);
    for (let lead = 0x80; lead < 0x100; lead++) {
      pair[0] = lead;
      for (let trail = 0x20; trail < 0x100; trail++) {
        pair[1] = trail;
        try {
          const char = decoder.decode(pair);
          if (!table.has(char)) table.set(char, [lead, trail]);
        } catch {
        }
      }
    }
  }

  reverseTables.set(definition.label, table);
  return table;
}

function encodeUtf16(text: string, little: boolean): Uint8Array {
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    out[i * 2 + (little ? 0 : 1)] = unit & 0xff;
    out[i * 2 + (little ? 1 : 0)] = unit >> 8;
  }
  return out;
}

// Contiguous WHATWG Encoding Standard `index gb18030 ranges` runs stored as
// `[codePointStart, pointerStart, length]` sorted by `codePointStart` (so BMP
// four-byte characters not in the 1/2-byte table resolve with binary search,
// without populating an exhaustive lookup table). Includes the U+E7C7 (59335)
// pointer 7457 mapping directly in sorted code-point order.
const GB18030_BMP_RANGES: readonly (readonly [number, number, number])[] = [
  [128, 0, 36], [165, 36, 2], [169, 38, 7], [178, 45, 5], [184, 50, 31], [216, 81, 8],
  [226, 89, 6], [235, 95, 1], [238, 96, 4], [244, 100, 3], [248, 103, 1], [251, 104, 1],
  [253, 105, 4], [258, 109, 17], [276, 126, 7], [284, 133, 15], [300, 148, 24], [325, 172, 3],
  [329, 175, 4], [334, 179, 29], [364, 208, 98], [463, 306, 1], [465, 307, 1], [467, 308, 1],
  [469, 309, 1], [471, 310, 1], [473, 311, 1], [475, 312, 1], [477, 313, 28], [506, 341, 87],
  [594, 428, 15], [610, 443, 101], [712, 544, 1], [716, 545, 13], [730, 558, 183], [930, 741, 1],
  [938, 742, 7], [962, 749, 1], [970, 750, 55], [1026, 805, 14], [1104, 819, 1], [1106, 820, 6637],
  [7744, 7458, 464], [8209, 7922, 2], [8215, 7924, 1], [8218, 7925, 2], [8222, 7927, 7], [8231, 7934, 9],
  [8241, 7943, 1], [8244, 7944, 1], [8246, 7945, 5], [8252, 7950, 112], [8365, 8062, 86], [8452, 8148, 1],
  [8454, 8149, 3], [8458, 8152, 12], [8471, 8164, 10], [8482, 8174, 62], [8556, 8236, 4], [8570, 8240, 22],
  [8596, 8262, 2], [8602, 8264, 110], [8713, 8374, 6], [8720, 8380, 1], [8722, 8381, 3], [8726, 8384, 4],
  [8731, 8388, 2], [8737, 8390, 2], [8740, 8392, 1], [8742, 8393, 1], [8748, 8394, 2], [8751, 8396, 5],
  [8760, 8401, 5], [8766, 8406, 10], [8777, 8416, 3], [8781, 8419, 5], [8787, 8424, 13], [8802, 8437, 2],
  [8808, 8439, 6], [8816, 8445, 37], [8854, 8482, 3], [8858, 8485, 11], [8870, 8496, 25], [8896, 8521, 82],
  [8979, 8603, 333], [9322, 8936, 10], [9372, 8946, 100], [9548, 9046, 4], [9588, 9050, 13], [9616, 9063, 3],
  [9622, 9066, 10], [9634, 9076, 16], [9652, 9092, 8], [9662, 9100, 8], [9672, 9108, 3], [9676, 9111, 2],
  [9680, 9113, 18], [9702, 9131, 31], [9735, 9162, 2], [9738, 9164, 54], [9793, 9218, 1], [9795, 9219, 2110],
  [11906, 11329, 2], [11909, 11331, 3], [11913, 11334, 2], [11917, 11336, 10], [11928, 11346, 15], [11944, 11361, 2],
  [11947, 11363, 3], [11951, 11366, 4], [11956, 11370, 2], [11960, 11372, 3], [11964, 11375, 14], [11979, 11389, 293],
  [12284, 11682, 4], [12292, 11686, 1], [12312, 11687, 5], [12319, 11692, 2], [12330, 11694, 20], [12351, 11714, 2],
  [12436, 11716, 7], [12447, 11723, 2], [12535, 11725, 5], [12543, 11730, 6], [12586, 11736, 246], [12842, 11982, 7],
  [12850, 11989, 113], [12964, 12102, 234], [13200, 12336, 12], [13215, 12348, 2], [13218, 12350, 34], [13253, 12384, 9],
  [13263, 12393, 2], [13267, 12395, 2], [13270, 12397, 113], [13384, 12510, 43], [13428, 12553, 298], [13727, 12851, 111],
  [13839, 12962, 11], [13851, 12973, 765], [14617, 13738, 85], [14703, 13823, 96], [14801, 13919, 14], [14816, 13933, 147],
  [14964, 14080, 218], [15183, 14298, 287], [15471, 14585, 113], [15585, 14698, 885], [16471, 15583, 264], [16736, 15847, 471],
  [17208, 16318, 116], [17325, 16434, 4], [17330, 16438, 43], [17374, 16481, 248], [17623, 16729, 373], [17997, 17102, 20],
  [18018, 17122, 193], [18212, 17315, 5], [18218, 17320, 82], [18301, 17402, 16], [18318, 17418, 441], [18760, 17859, 50],
  [18811, 17909, 2], [18814, 17911, 4], [18820, 17915, 1], [18823, 17916, 20], [18844, 17936, 3], [18848, 17939, 22],
  [18872, 17961, 703], [19576, 18664, 39], [19620, 18703, 111], [19738, 18814, 148], [19887, 18962, 81], [40870, 19043, 14426],
  [59244, 33469, 1], [59335, 7457, 1], [59336, 33470, 1], [59367, 33471, 13], [59413, 33484, 1], [59417, 33485, 5],
  [59423, 33490, 7], [59431, 33497, 4], [59437, 33501, 4], [59443, 33505, 8], [59452, 33513, 7], [59460, 33520, 16],
  [59478, 33536, 14], [59493, 33550, 4295], [63789, 37845, 76], [63866, 37921, 27], [63894, 37948, 81], [63976, 38029, 9],
  [63986, 38038, 26], [64016, 38064, 1], [64018, 38065, 1], [64021, 38066, 3], [64025, 38069, 6], [64034, 38075, 1],
  [64037, 38076, 2], [64042, 38078, 1030], [65074, 39108, 1], [65093, 39109, 4], [65107, 39113, 1], [65112, 39114, 1],
  [65127, 39115, 1], [65132, 39116, 149], [65375, 39265, 129], [65510, 39394, 26],
];

function gb18030PointerToBytes(pointer: number): number[] {
  let remaining = pointer;
  const b4 = 0x30 + (remaining % 10);
  remaining = Math.floor(remaining / 10);
  const b3 = 0x81 + (remaining % 126);
  remaining = Math.floor(remaining / 126);
  const b2 = 0x30 + (remaining % 10);
  const b1 = 0x81 + Math.floor(remaining / 10);
  return [b1, b2, b3, b4];
}

function encodeGb18030FourByte(codePoint: number): number[] | undefined {
  if (codePoint >= 0x10000 && codePoint <= 0x10ffff) {
    return gb18030PointerToBytes(189000 + (codePoint - 0x10000));
  }

  let lo = 0;
  let hi = GB18030_BMP_RANGES.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [cpStart, pointerStart, length] = GB18030_BMP_RANGES[mid]!;
    if (codePoint < cpStart) {
      hi = mid - 1;
    } else if (codePoint >= cpStart + length) {
      lo = mid + 1;
    } else {
      return gb18030PointerToBytes(pointerStart + (codePoint - cpStart));
    }
  }
  return undefined;
}

export function encodeCharset(name: string, text: string): Uint8Array {
  const definition = definitionFor(name);
  if (definition.decodeOnly) {
    throw new OperationError(`${definition.name} can be read but not written.`);
  }
  if (definition.identity) {
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code > 0xff) {
        throw new OperationError(`Latin-1 has no way to write '${text[i] ?? ''}'.`);
      }
      out[i] = code;
    }
    return out;
  }
  if (definition.label === 'utf-8') return runtime.encode(text);
  if (definition.label === 'utf-16le') return encodeUtf16(text, true);
  if (definition.label === 'utf-16be') return encodeUtf16(text, false);

  const table = reverseTable(definition);
  const out: number[] = [];
  for (const char of text) {
    let bytes = table.get(char);
    if (!bytes && definition.label === 'gb18030') {
      const codePoint = char.codePointAt(0);
      if (codePoint !== undefined) {
        bytes = encodeGb18030FourByte(codePoint);
      }
    }
    if (!bytes) {
      throw new OperationError(
        `${definition.name} has no way to write '${char}' (U+${(char.codePointAt(0) ?? 0)
          .toString(16)
          .toUpperCase()
          .padStart(4, '0')}).`,
      );
    }
    out.push(...bytes);
  }
  return new Uint8Array(out);
}

export function isEncodable(name: string): boolean {
  return BY_NAME.get(name)?.decodeOnly !== true && BY_NAME.has(name);
}

export function encodeCharsetLossy(name: string, text: string): Uint8Array {
  try {
    return encodeCharset(name, text);
  } catch {
    const out: number[] = [];
    for (const char of text) {
      try {
        out.push(...encodeCharset(name, char));
      } catch {
        out.push(0x3f);
      }
    }
    return new Uint8Array(out);
  }
}
