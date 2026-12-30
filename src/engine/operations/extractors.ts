import { bytesToLatin1, toBytes } from '../core/bytes';
import { arg, type Operation } from './types';

const URL_RE = /\b(?:https?|ftp):\/\/[^\s<>"'`]+/gi;
const IPV4_RE = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
// Treat "+" as a word character at the start so the boundary doesn't skip it.
const EMAIL_RE = /(?<![\w+])[\w+][\w.%+-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const DOMAIN_RE = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}\b/gi;
const HASH_RE = /\b[0-9a-f]{32}\b|\b[0-9a-f]{40}\b|\b[0-9a-f]{64}\b/gi;

function collect(input: string, pattern: RegExp, unique: boolean): string {
  const matches = input.match(pattern) ?? [];
  const result = unique ? [...new Set(matches)] : matches;
  return result.length ? result.join('\n') : '(nothing found)';
}

function utf16Unit(input: string, i: number): number {
  return input.charCodeAt(i) | (input.charCodeAt(i + 1) << 8);
}

function* utf16Runs(input: string, offset: number, limit = input.length) {
  let start = offset;
  let length = 0;
  let pairs = 0;
  let repeatedHigh = 0;
  let latinTail = 0;
  let latinCount = 0;
  for (let i = offset; i <= limit; i += 2) {
    const code = i + 1 < limit ? utf16Unit(input, i) : -1;
    const high = code >= 0xd800 && code <= 0xdbff;
    const next = high && i + 3 < limit ? utf16Unit(input, i + 2) : -1;
    const pair = next >= 0xdc00 && next <= 0xdfff;
    const char = pair ? String.fromCharCode(code, next) : String.fromCharCode(code);
    if (code >= 32 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(char)) {
      length++;
      if (length > 1 && !pair && input[i + 1] === input[i - 1]) repeatedHigh++;
      latinTail = code <= 0xff ? latinTail + 1 : 0;
      if (code <= 0xff) latinCount++;
      if (pair) pairs++;
    } else {
      if (length) {
        let stop = i;
        while (stop + 1 < limit) {
          const unit = utf16Unit(input, stop);
          if (unit >= 32 && unit !== 127) break;
          stop += 2;
        }
        const delimiters = stop - i;
        if (code >= 0xd800 && code <= 0xdfff) stop += pair ? 4 : 2;
        // A shifted U+xx00 and a NUL can mimic a Latin tail. At a partial
        // final unit, keep a two-letter suffix if the entire run is text.
        const partialTail = latinTail === 2 && i === limit - 1 && isLetterRun(input, start, i);
        const tail = latinCount === length || latinCount >= 3 || partialTail ? latinTail : 0;
        yield { start, end: i, length, pairs, repeatedHigh, latinTail: tail, stop, delimiters };
      }
      start = i + (pair ? 4 : 2);
      length = pairs = 0;
      repeatedHigh = latinTail = latinCount = 0;
    }
    if (pair) i += 2;
  }
}

// Only rescan structurally tied regions. A shifted reading of text
// can introduce symbols in place of letters even with no terminator.
function isLetterRun(input: string, start: number, end: number): boolean {
  const offset = start % 2 === end % 2 ? start : start + 1;
  for (let i = offset; i < end; i += 2) {
    if (!/[\p{L}\p{Zs}]/u.test(String.fromCharCode(utf16Unit(input, i)))) return false;
  }
  return true;
}

function* selectedRuns(input: string, alignment: string) {
  if (alignment === 'Even' || alignment === 'Odd') {
    yield* utf16Runs(input, alignment === 'Even' ? 0 : 1);
    return;
  }

  const cursor = (offset: number) => {
    const runs = utf16Runs(input, offset);
    return { runs, next: runs.next().value };
  };
  const summary = () => ({
    end: 0, stop: 0, pairs: 0, gaps: 0, repeatedHigh: 0, breaks: 0,
    delimiters: 0, latinTail: 0, length: 0,
  });
  let even = cursor(0);
  let odd = cursor(1);

  const earlier = () => (even.next?.start ?? Infinity) < (odd.next?.start ?? Infinity) ? even : odd;

  while (even.next || odd.next) {
    // Merge the two streams by byte offset without suppressing overlaps.
    if (alignment === 'Both') {
      const side = earlier();
      const run = side.next;
      if (!run) break;
      yield run;
      side.next = side.runs.next().value;
      continue;
    }

    // A shifted run can span multiple strings. Compare complete overlapping
    // regions, keeping only a summary and one pending run per alignment.
    const a = summary();
    const b = summary();
    const start = Math.min(even.next?.start ?? Infinity, odd.next?.start ?? Infinity);
    let end = start;
    do {
      const side = earlier();
      const run = side.next;
      if (!run) break;
      const stats = side === even ? a : b;
      // A late first run can also hide a broken unit at the leading edge.
      if (run.start > (stats.stop || start + 1)) stats.gaps++;
      stats.end = run.end;
      stats.stop = run.stop;
      stats.pairs += run.pairs;
      stats.length += run.length;
      if (run.length > 1) {
        if (run.delimiters) stats.delimiters += run.delimiters;
        else if (run.stop > run.end) stats.breaks++;
        // Mixed scripts can change the high byte mid-run. Require more
        // than one coincidence, and give fully uniform runs a tie-break.
        if (run.repeatedHigh >= 2) {
          stats.repeatedHigh += run.repeatedHigh === run.length - 1 ? run.length : run.repeatedHigh;
        }
        if (run.latinTail >= 2) stats.latinTail += run.latinTail;
      }
      end = Math.max(end, run.end);
      side.next = side.runs.next().value;
    } while ((even.next && even.next.start < end) || (odd.next && odd.next.start < end));

    // A shifted delimiter can borrow the last high byte of the string.
    // Prefer the later boundary unless it clips the next printable run.
    let boundary = 0;
    if (a.stop > a.end && b.stop > b.end) {
      boundary = a.stop - b.stop;
      if (even.next?.start === a.stop && odd.next?.start === b.stop) {
        const continuation = even.next.end - odd.next.end;
        if (continuation > 1 && !odd.next.delimiters) boundary = continuation;
        if (continuation < -1 && !even.next.delimiters) boundary = continuation;
      }
    }

    // Resolve alignment independently of the minimum length. Raising the
    // threshold must only filter results, never switch to a shifted reading.
    let rank =
      a.pairs - b.pairs || b.gaps - a.gaps ||
      (Math.abs(a.end - b.end) > 1 ? a.end - b.end : 0) ||
      // A uniform script is stronger evidence than two apparent Latin
      // units at the end of a mixed run shifted into its terminator.
      (a.latinTail === 2 && b.repeatedHigh === b.length && b.length >= 4 ? -1 : 0) ||
      (b.latinTail === 2 && a.repeatedHigh === a.length && a.length >= 4 ? 1 : 0) ||
      a.latinTail - b.latinTail ||
      boundary ||
      a.repeatedHigh - b.repeatedHigh ||
      a.delimiters - b.delimiters || a.breaks - b.breaks ||
      a.length - b.length;
    if (!rank && !a.pairs && (a.delimiters || input[end - 1] !== '\0')) {
      rank = Number(isLetterRun(input, start, a.end)) -
        Number(isLetterRun(input, start, b.end));
    }
    const winner = rank === 0 ? start % 2 : rank > 0 ? 0 : 1;
    yield* utf16Runs(input, start % 2 === winner ? start : start + 1, end);

    // Consume a full separator. With extra padding, the last zero may
    // instead be the low byte of a printable unit on the other alignment.
    const chosen = winner === 0 ? a : b;
    const resume = chosen.delimiters > 2 ? chosen.stop - 1 : chosen.stop + 1;
    if (even.next && even.next.start < chosen.stop) even = cursor(resume);
    if (odd.next && odd.next.start < chosen.stop) odd = cursor(resume);
  }
}

function extractUtf16(input: string, min: number, alignment: string): string {
  const output: string[] = [];
  for (const run of selectedRuns(input, alignment)) {
    if (run.length < min) continue;
    if (output.length) output.push('\n');
    if (alignment === 'Both') output.push(`[${run.start % 2 ? 'Odd' : 'Even'} @ ${run.start}] `);
    let chunk = '';
    for (let i = run.start; i < run.end; i += 2) {
      const code = utf16Unit(input, i);
      chunk += String.fromCharCode(code);
      if (i + 2 === run.end || (chunk.length >= 4096 && (code < 0xd800 || code > 0xdbff))) {
        output.push(bytesToLatin1(toBytes(chunk)));
        chunk = '';
      }
    }
  }
  return output.join('') || '(no printable runs found)';
}

export const extractorOperations: Operation[] = [
  {
    id: 'extract-urls',
    name: 'Extract URLs',
    category: 'Extractors',
    description: 'Finds every http, https, and ftp URL in the input.',
    aliases: ['find urls', 'grep urls', 'links'],
    args: [{ name: 'Unique', type: 'boolean', value: true }],
    run: (input, args) => collect(input, URL_RE, arg(args, 'Unique', true)),
  },
  {
    id: 'extract-ips',
    name: 'Extract IP addresses',
    category: 'Extractors',
    description: 'Finds IPv4 addresses in the input.',
    aliases: ['find ips', 'grep ip', 'ipv4'],
    args: [{ name: 'Unique', type: 'boolean', value: true }],
    run: (input, args) => collect(input, IPV4_RE, arg(args, 'Unique', true)),
  },
  {
    id: 'extract-emails',
    name: 'Extract email addresses',
    category: 'Extractors',
    description: 'Finds email addresses in the input.',
    aliases: ['find emails', 'grep email'],
    args: [{ name: 'Unique', type: 'boolean', value: true }],
    run: (input, args) => collect(input, EMAIL_RE, arg(args, 'Unique', true)),
  },
  {
    id: 'extract-domains',
    name: 'Extract domains',
    category: 'Extractors',
    description: 'Finds domain names in the input.',
    aliases: ['find domains', 'hostnames'],
    args: [{ name: 'Unique', type: 'boolean', value: true }],
    run: (input, args) => collect(input, DOMAIN_RE, arg(args, 'Unique', true)),
  },
  {
    id: 'extract-hashes',
    name: 'Extract hashes',
    category: 'Extractors',
    description: 'Finds MD5, SHA-1 and SHA-256 digests in the input.',
    aliases: ['find hashes', 'grep hash'],
    args: [{ name: 'Unique', type: 'boolean', value: true }],
    run: (input, args) => collect(input, HASH_RE, arg(args, 'Unique', true)),
  },
  {
    id: 'defang',
    name: 'Defang IOCs',
    category: 'Extractors',
    description: 'Makes URLs and IP addresses unclickable so they can be shared safely.',
    aliases: ['defang url', 'neuter', 'make safe'],
    args: [
      { name: 'Dots', type: 'boolean', value: true },
      { name: 'Scheme separators', type: 'boolean', value: true },
      { name: 'http and https', type: 'boolean', value: true },
      { name: 'At signs', type: 'boolean', value: true },
      {
        name: 'Bracket style',
        type: 'option',
        value: 'Square',
        options: ['Square', 'Round', 'Curly'],
        hint: 'Which brackets to wrap in. Ticketing systems differ about what they will not linkify.',
      },
    ],
    run: (input, args) => {
      const style = String(arg(args, 'Bracket style', 'Square'));
      const [open, close] =
        style === 'Round' ? ['(', ')'] : style === 'Curly' ? ['{', '}'] : ['[', ']'];

      let out = input;
      if (arg(args, 'Dots', true)) out = out.replace(/\./g, `${open}.${close}`);
      if (arg(args, 'Scheme separators', true)) {
        out = out.replace(/(?<!\[|\(|\{):\/\/(?!\]|\)|\})/g, `${open}://${close}`);
      }
      if (arg(args, 'http and https', true)) out = out.replace(/\bhttp(?=s?(?:\[:\/\/\]|\(:\/\/\)|\{:\/\/\}|:\/\/))/gi, 'hxxp');
      if (arg(args, 'At signs', true)) out = out.replace(/@/g, `${open}at${close}`);
      return out;
    },
  },
  {
    id: 'refang',
    name: 'Refang IOCs',
    category: 'Extractors',
    description: 'Reverses defanging, restoring real URLs and addresses.',
    aliases: ['fang', 'undefang', 'restore url'],
    args: [],
    run: (input) =>
      input
        .replace(/\[\.\]|\(\.\)|\{\.\}/g, '.')
        .replace(/\[:\/\/\]|\(:\/\/\)|\{:\/\/\}|\[\/\/\]/g, '://')
        .replace(/\bhxxp/gi, 'http')
        .replace(/\[at\]|\(at\)|\{at\}/gi, '@')
        .replace(/\[:\]|\(:\)|\{:\}/g, ':'),
    detection: {
      formatName: 'Defanged IOC',
      pattern: /hxxp|\[\.\]|\[:\/\/\]|\[at\]/i,
      minLength: 6,
    },
  },
  {
    id: 'strings',
    name: 'Extract strings',
    category: 'Forensics',
    description: 'Pulls readable text out of binary data, like the strings utility. ' +
      'UTF-16LE estimates alignment by default. Choose Even or Odd to fix the starting byte parity, ' +
      'or Both to show overlapping runs with zero-based byte offsets.',
    aliases: ['strings', 'printable'],
    args: [
      { name: 'Minimum length', type: 'number', value: 4 },
      { name: 'Encoding', type: 'option', value: 'ASCII', options: ['ASCII', 'UTF-16LE'] },
      {
        name: 'Byte Alignment', type: 'option', value: 'Auto',
        options: ['Auto', 'Even', 'Odd', 'Both'],
        visibleWhen: { name: 'Encoding', value: 'UTF-16LE' },
      },
    ],
    run: (input, args) => {
      const min = Math.max(1, Number(arg(args, 'Minimum length', 4)));
      if (arg(args, 'Encoding', 'ASCII') === 'UTF-16LE') {
        return extractUtf16(input, min, arg(args, 'Byte Alignment', 'Auto'));
      }
      const found = input.match(new RegExp(`[\\x20-\\x7e]{${min},}`, 'g')) ?? [];
      return found.length ? found.join('\n') : '(no printable runs found)';
    },
  },
];
