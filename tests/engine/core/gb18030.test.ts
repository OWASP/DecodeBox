import { describe, expect, it } from 'vitest';

import {
  gb18030FourByteEncoding,
  gb18030SpecialTwoByteEncoding,
} from '../../../src/engine/core/gb18030';

function hex(bytes: number[] | null): string | null {
  return bytes?.map((byte) => byte.toString(16).padStart(2, '0')).join('') ?? null;
}

describe('GB18030 mapping', () => {
  it('encodes BMP and supplementary characters using four-byte ranges', () => {
    expect(hex(gb18030FourByteEncoding(0x0100))).toBe('81308b38');
    expect(hex(gb18030FourByteEncoding(0x10000))).toBe('90308130');
    expect(hex(gb18030FourByteEncoding(0x20000))).toBe('95328236');
  });

  it('handles important GB18030 range boundaries', () => {
    expect(hex(gb18030FourByteEncoding(0xffff))).toBe('8431a439');
    expect(hex(gb18030FourByteEncoding(0x10000))).toBe('90308130');
  });

  it('handles the special U+E7C7 range pointer', () => {
    expect(hex(gb18030FourByteEncoding(0xe7c7))).toBe('8135f437');
  });

  it('rejects non-scalar values and ASCII in the four-byte helper', () => {
    expect(gb18030FourByteEncoding(0x7f)).toBeNull();
    expect(gb18030FourByteEncoding(0xd800)).toBeNull();
    expect(gb18030FourByteEncoding(0x110000)).toBeNull();
  });

  it('supports all 18 special private-use two-byte mappings', () => {
  const mappings = [
    [0xe78d, 0xa6, 0xd9],
    [0xe78e, 0xa6, 0xda],
    [0xe78f, 0xa6, 0xdb],
    [0xe790, 0xa6, 0xdc],
    [0xe791, 0xa6, 0xdd],
    [0xe792, 0xa6, 0xde],
    [0xe793, 0xa6, 0xdf],
    [0xe794, 0xa6, 0xec],
    [0xe795, 0xa6, 0xed],
    [0xe796, 0xa6, 0xf3],
    [0xe81e, 0xfe, 0x59],
    [0xe826, 0xfe, 0x61],
    [0xe82b, 0xfe, 0x66],
    [0xe82c, 0xfe, 0x67],
    [0xe832, 0xfe, 0x6d],
    [0xe843, 0xfe, 0x7e],
    [0xe854, 0xfe, 0x90],
    [0xe864, 0xfe, 0xa0],
  ] as const;

  for (const [codePoint, lead, trail] of mappings) {
    expect(gb18030SpecialTwoByteEncoding(codePoint)).toEqual([
      lead,
      trail,
    ]);
  }
});
});
