import { OperationError } from '../types';

// Base58 treats the whole input as one large number. Changing the base one digit
// at a time touches the whole number for every digit, so the time grew with the
// square of the input. Here the number is cut into a high and a low half, over
// and over, until the pieces are small enough for ordinary numbers. BigInt does
// the large divisions and multiplications, and no new dependency is needed.

// 58^9 is below 2^53, so a block of 9 digits is exact in a plain number.
const BLOCK = 9;

const powers: bigint[] = [58n ** BigInt(BLOCK)];

// 58^(BLOCK * 2^level): the value of one digit just past a block of that many digits.
function power(level: number): bigint {
  while (powers.length <= level) {
    const last = powers[powers.length - 1]!;
    powers.push(last * last);
  }
  return powers[level]!;
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

function bytesToBigInt(bytes: Uint8Array, from: number): bigint {
  const parts: string[] = [];
  for (let i = from; i < bytes.length; i++) parts.push(HEX[bytes[i]!]!);
  return BigInt('0x' + parts.join(''));
}

function bigIntToBytes(value: bigint): number[] {
  if (value === 0n) return [];
  let hex = value.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  const out = new Array<number>(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function encodeBase58(bytes: Uint8Array, alphabet: string): string {
  if (bytes.length === 0) return '';
  // Leading zero bytes are written as one zero digit each and set aside. They have
  // no place in the number itself.
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const lead = alphabet[0]!.repeat(zeros);
  if (zeros === bytes.length) return lead;

  const value = bytesToBigInt(bytes, zeros);
  let top = 0;
  while (value >= power(top)) top++;

  const digits = new Uint8Array(BLOCK * 2 ** top);
  let at = 0;
  // Writes `value` as exactly BLOCK * 2^level digits when `padded`, or without
  // leading zero digits when not.
  const write = (n: bigint, level: number, padded: boolean): void => {
    if (padded && n === 0n) {
      at += BLOCK * 2 ** level;
      return;
    }
    if (level === 0) {
      let small = Number(n);
      const block = new Array<number>(BLOCK);
      for (let i = BLOCK - 1; i >= 0; i--) {
        block[i] = small % 58;
        small = Math.floor(small / 58);
      }
      let first = 0;
      if (!padded) while (first < BLOCK - 1 && block[first] === 0) first++;
      for (let i = first; i < BLOCK; i++) digits[at++] = block[i]!;
      return;
    }
    const divisor = power(level - 1);
    const high = n / divisor;
    const low = n % divisor;
    if (!padded && high === 0n) {
      write(low, level - 1, false);
      return;
    }
    write(high, level - 1, padded);
    write(low, level - 1, true);
  };
  write(value, top, false);

  const codes = Array.from(alphabet, (char) => char.charCodeAt(0));
  let out = lead;
  for (let i = 0; i < at; i += 8192) {
    const chunk = new Array<number>(Math.min(8192, at - i));
    for (let j = 0; j < chunk.length; j++) chunk[j] = codes[digits[i + j]!]!;
    out += String.fromCharCode(...chunk);
  }
  return out;
}

export function decodeBase58(text: string, alphabet: string): Uint8Array {
  const cleaned = text.trim();
  const digits = new Uint8Array(cleaned.length);
  let length = 0;
  for (let i = 0; i < cleaned.length; ) {
    const code = cleaned.codePointAt(i)!;
    const char = String.fromCodePoint(code);
    const index = alphabet.indexOf(char);
    if (index === -1) throw new OperationError(`'${char}' is not a Base58 character.`);
    digits[length++] = index;
    i += char.length;
  }

  let zeros = 0;
  while (zeros < length && digits[zeros] === 0) zeros++;

  let value = 0n;
  if (zeros < length) {
    let top = 0;
    while (BLOCK * 2 ** top < length - zeros) top++;
    // Reads the BLOCK * 2^level digits that end just before `end`. Positions
    // before the first digit count as zero.
    const read = (end: number, level: number): bigint => {
      if (end <= zeros) return 0n;
      if (level === 0) {
        let small = 0;
        for (let i = Math.max(zeros, end - BLOCK); i < end; i++) small = small * 58 + digits[i]!;
        return BigInt(small);
      }
      const half = BLOCK * 2 ** (level - 1);
      return read(end - half, level - 1) * power(level - 1) + read(end, level - 1);
    };
    value = read(length, top);
  }

  const bytes = bigIntToBytes(value);
  const out = new Uint8Array(zeros + bytes.length);
  out.set(bytes, zeros);
  return out;
}
