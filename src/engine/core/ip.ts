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

function embeddedIPv4ToHex(text: string): string {
  const mixed = /^(.*:)([^:]*\.[^:]*)$/.exec(text);
  if (!mixed) return text;
  if (!EMBEDDED_IPV4.test(mixed[2]!)) {
    throw new OperationError(`'${mixed[2]}' is not an IPv4 address.`);
  }
  const value = parseIPv4(mixed[2]!);
  return `${mixed[1]}${(value >>> 16).toString(16)}:${(value & 0xffff).toString(16)}`;
}

export function expandIPv6(text: string): string {
  const trimmed = embeddedIPv4ToHex(text.trim());
  const halves = trimmed.split('::');
  if (halves.length > 2) throw new OperationError('An IPv6 address may contain only one "::".');

  // Keep empty groups so a stray ':' (leading, trailing or ':::') fails the group check below.
  const readGroups = (part: string): string[] => (part === '' ? [] : part.split(':'));
  const head = readGroups(halves[0] as string);
  const tail = halves.length === 2 ? readGroups(halves[1] as string) : [];
  const missing = 8 - head.length - tail.length;

  if (halves.length === 1 && head.length !== 8) {
    throw new OperationError('A full IPv6 address needs eight groups.');
  }
  if (missing < 0) throw new OperationError('Too many groups for an IPv6 address.');
  if (halves.length === 2 && missing < 1) {
    throw new OperationError('The "::" in an IPv6 address must stand for at least one group.');
  }

  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...tail];
  return groups
    .map((group) => {
      if (!/^[0-9a-fA-F]{1,4}$/.test(group)) {
        throw new OperationError(`'${group}' is not a valid IPv6 group.`);
      }
      return group.toLowerCase().padStart(4, '0');
    })
    .join(':');
}

// Do not split at defanged separators, even before an escaped colon.
// Only a period or an ellipsis may separate the address from a text boundary.
export const IPV6_CANDIDATE =
  /(?<![\w:.]|[([{][.:][)\]}]\\?)[a-f\d]*:[a-f\d]*:[a-f\d:.]*(?<!\.)(?![([{][.:][)\]}])(?=(?:\.{3}|\.)?(?![\w:.]))/gi;

export function isIPv6(text: string): boolean {
  // At most six four-digit groups, six colons and a 15-character IPv4 tail.
  if (text.length > 45 || !text.includes(':')) return false;
  try {
    expandIPv6(text);
    return true;
  } catch (error) {
    if (error instanceof OperationError) return false;
    throw error;
  }
}
