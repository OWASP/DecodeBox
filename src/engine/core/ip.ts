import { OperationError } from '../types';

export function parseIPv4(text: string): number {
  const parts = text.trim().split('.');
  if (parts.length !== 4) throw new OperationError(`'${text}' is not an IPv4 address.`);
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      throw new OperationError(`'${text}' has an octet that is not a decimal number.`);
    }
    // 010 is 8 to inet_aton(3) and browsers but 10 here, so refuse it rather than guess.
    if (part.length > 1 && part.startsWith('0')) {
      throw new OperationError(`'${text}' has an octet with a leading zero, which some tools read as octal.`);
    }
    const octet = Number(part);
    if (octet > 255) {
      throw new OperationError(`'${text}' has an octet outside 0-255.`);
    }
    value = value * 256 + octet;
  }
  return value >>> 0;
}

// RFC 4291 2.2 lets the last 32 bits be written as an IPv4 address
// (::ffff:192.0.2.1); turn that into the two hex groups it stands for.
// Same rule as packets.ts: four 0-255 octets, no leading zeros or spaces.
const EMBEDDED_IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

export function isIPv4(text: string): boolean {
  return EMBEDDED_IPV4.test(text);
}

// Return the groups or the diagnostic. Only operations that require an address throw.
function parseIPv6(text: string): string[] | string {
  const mixed = text.includes('.') && /^(.*:)([^:]*\.[^:]*)$/.exec(text);
  if (mixed) {
    if (!EMBEDDED_IPV4.test(mixed[2]!)) return `'${mixed[2]}' is not an IPv4 address.`;
    const value = parseIPv4(mixed[2]!);
    text = `${mixed[1]}${(value >>> 16).toString(16)}:${(value & 0xffff).toString(16)}`;
  }

  let groups: string[];
  if (text.includes('::')) {
    const halves = text.split('::');
    if (halves.length > 2) return 'An IPv6 address may contain only one "::".';

    // Keep empty groups so a stray ':' or ':::' fails the group check below.
    const head = halves[0] ? halves[0].split(':') : [];
    const tail = halves[1] ? halves[1].split(':') : [];
    const missing = 8 - head.length - tail.length;
    if (missing < 0) return 'Too many groups for an IPv6 address.';
    if (missing === 0) return 'The "::" in an IPv6 address must stand for at least one group.';
    groups = [...head, ...Array<string>(missing).fill('0'), ...tail];
  } else {
    groups = text.split(':');
    if (groups.length !== 8) return 'A full IPv6 address needs eight groups.';
  }

  for (const group of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(group)) return `'${group}' is not a valid IPv6 group.`;
  }
  return groups;
}

export function expandIPv6(text: string): string {
  const groups = parseIPv6(text.trim());
  if (typeof groups === 'string') throw new OperationError(groups);
  return groups.map((group) => group.toLowerCase().padStart(4, '0')).join(':');
}

// RFC 5952 4.2: strip leading zeros and compress the longest run of at least two
// zero groups; ties go to the first run.
export function compressIPv6(text: string): string {
  const groups = expandIPv6(text).split(':').map((g) => g.replace(/^0+(?=.)/, ''));

  let bestStart = -1;
  let bestLength = 0;
  let start = -1;
  let length = 0;

  for (let i = 0; i <= groups.length; i++) {
    if (i < groups.length && groups[i] === '0') {
      if (start === -1) start = i;
      length++;
    } else {
      if (length > bestLength) {
        bestLength = length;
        bestStart = start;
      }
      start = -1;
      length = 0;
    }
  }

  if (bestLength < 2) return groups.join(':');
  const head = groups.slice(0, bestStart).join(':');
  const tail = groups.slice(bestStart + bestLength).join(':');
  return `${head}::${tail}`;
}

// Only known log labels may touch the address.
const START = /(?<![\w:.]|[([{][.:][)\]}]\\?)/;
// In "src:::1", the first colon belongs to the label and "::1" is the address.
const LABEL = /(?<=(?:^|[\s,;[(])(?:src|dst|addr|peer|source|destination):)/;
// Leave a single colon before whitespace or end of input outside the match, keeping "::".
const ADDRESS = /[a-f\d]*:[a-f\d]*:[a-f\d:.]*(?<!\.|[^:]:)/;
const END = /(?![([{][.:][)\]}])(?=(?:\.{3}|\.)?(?![\w:.])|(?<!:):(?=\s|$))/;

export const IPV6_CANDIDATE = new RegExp(
  `(?:${START.source}|${LABEL.source})${ADDRESS.source}${END.source}`,
  'gi',
);

export function isIPv6(text: string): boolean {
  // Without "::", even eight single-digit groups need seven separators.
  if (text.length < 15 && !text.includes('::')) return false;
  // At most six four-digit groups, six colons and a 15-character IPv4 tail.
  return text.length <= 45 && text.includes(':') && Array.isArray(parseIPv6(text.trim()));
}
