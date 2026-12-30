import { describe, expect, it } from 'vitest';
import {
  analyse,
  bake,
  bytesToLatin1,
  detect,
  fileSignatureOf,
  hints,
  identify,
  imageMime,
  matchSignature,
} from '../../../src/engine';
import { findIssues } from '../../../src/engine/analysis/findings';
import { isBmp } from '../../../src/engine/core/imageSignature';
import {
  hasBmpHeader,
  hasPeHeader,
  MAX_PE_HEADER_OFFSET,
} from '../../../src/engine/core/signatures';

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/\s+/g, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

// 2x2 24-bit BITMAPINFOHEADER BMP (70 bytes, pixel offset 54, DIB size 40)
const VALID_BMP_BYTES = hexToBytes(
  '424d460000000000000036000000280000000200000002000000010018000000000010000000' +
    'c40e0000c40e00000000000000000000ff0000ffffff00000000ff00ff000000',
);

// Minimal 1x1 24-bit OS/2 BITMAPCOREHEADER BMP (30 bytes, pixel offset 26, DIB size 12)
const VALID_OS2_BMP_BYTES = hexToBytes(
  '424d1e000000000000001a0000000c0000000100010001001800ffffff00',
);

function buildValidPe(eLfanew = 0x40): Uint8Array {
  const out = new Uint8Array(eLfanew + 24);
  out[0] = 0x4d; // 'M'
  out[1] = 0x5a; // 'Z'
  // Synthetic DOS stub bytes between 0x02 and 0x3b so Base64-encoded PE has realistic entropy
  for (let i = 2; i < 0x3c; i++) out[i] = (i * 37 + 13) & 0xff;
  const view = new DataView(out.buffer);
  view.setUint32(0x3c, eLfanew, true);
  // PE\0\0 signature
  out[eLfanew] = 0x50;
  out[eLfanew + 1] = 0x45;
  out[eLfanew + 2] = 0x00;
  out[eLfanew + 3] = 0x00;
  // Minimal 20-byte COFF header: x86-64 machine (0x8664), executable characteristics (0x0022)
  view.setUint16(eLfanew + 4, 0x8664, true);
  view.setUint16(eLfanew + 22, 0x0022, true);
  return out;
}

const VALID_PE_BYTES = buildValidPe(0x40);
const VALID_PE_AT_0X80 = buildValidPe(0x80);

const VALID_ELF_BYTES = hexToBytes(
  '7f454c46020101000000000000000000' +
    '02003e0001000000001040000000000040000000000000000000000000000000' +
    '00000000400038000000400000000000' +
    '554889e54883ec10c745fc010203048b45fc83c005c9c390662e0f1f84000000',
);

const VALID_MACHO_LE64_BYTES = hexToBytes('cffaedfe070000010300000002000000');
const VALID_MACHO_BE64_BYTES = hexToBytes('feedfacf010000070000000300000002');

function withPrefix(prefixLength: number, payload: Uint8Array, suffixLength = 16): Uint8Array {
  const out = new Uint8Array(prefixLength + payload.length + suffixLength);
  out.fill(0x41);
  out.set(payload, prefixLength);
  return out;
}

describe('BMP and PE structural header validation', () => {
  const bmwSentence =
    'BMW announced today that their new electric vehicle will launch next spring.';
  const mzOrderText = 'MZ-2026-001 order summary';
  const mzOrderB64 = Buffer.from(mzOrderText, 'utf8').toString('base64');
  const randomMzB64 = 'TVo123456789';

  describe('reported plain-text false positives', () => {
    it('does not treat plain text starting with "BM" as a BMP image or trigger CTF image hints', async () => {
      const bytes = new TextEncoder().encode(bmwSentence);
      expect(hasBmpHeader(bytes)).toBe(false);
      expect(isBmp(bytes)).toBe(false);
      expect(imageMime(bytes)).toBeNull();
      expect(matchSignature(bytes)).toBeNull();
      expect(fileSignatureOf(bmwSentence)).toBeNull();
      expect(await identify(bmwSentence)).toBeNull();

      const baked = await bake(bmwSentence, { id: 'plain', name: 'plain', steps: [] });
      expect(baked.outputType).not.toBe('image');

      const ctfReport = await hints(bmwSentence);
      const imageHints = ctfReport.hints.filter((h) => h.id.startsWith('image-'));
      expect(imageHints).toEqual([]);
    });

    it('does not flag Base64-encoded "MZ" plain text as a PE executable or CWE-506 finding', async () => {
      expect(mzOrderB64).toBe('TVotMjAyNi0wMDEgb3JkZXIgc3VtbWFyeQ==');
      expect(await identify(mzOrderText)).toBeNull();
      expect(fileSignatureOf(mzOrderText)).toBeNull();
      expect(findIssues(mzOrderText, 1, 'Base64', 'text')).toEqual([]);

      const report = await analyse(mzOrderB64);
      expect(report.findings.some((f) => f.id === 'embedded-executable')).toBe(false);

      const candidates = await detect(mzOrderB64);
      const base64Candidate = candidates.find((c) => c.steps[0]?.opId === 'from-base64');
      expect(base64Candidate).toBeDefined();
      expect(base64Candidate?.evidence.some((e) => /PE|MZ/i.test(e.label))).toBe(false);
    });

    it('does not boost random Base64 starting with "TVo" via PE lookahead', async () => {
      const candidates = await detect(randomMzB64);
      const base64Candidate = candidates.find((c) => c.steps[0]?.opId === 'from-base64');
      expect(base64Candidate?.evidence.some((e) => /PE|MZ/i.test(e.label))).not.toBe(true);
    });

    it('does not match >=64-byte plain text starting with "MZ" as parse-pe', async () => {
      const longMzText = 'MZ-2026-001 '.repeat(8);
      expect(longMzText.length).toBeGreaterThanOrEqual(64);
      expect(hasPeHeader(new TextEncoder().encode(longMzText))).toBe(false);
      expect(await identify(longMzText)).toBeNull();

      const candidates = await detect(longMzText);
      expect(candidates.some((c) => c.steps[0]?.opId === 'parse-pe')).toBe(false);
    });
  });

  describe('truncated headers and bare DOS MZ stubs', () => {
    it('rejects truncated or malformed BMP headers', () => {
      // Truncated before minimum 26-byte header, inside 40-byte DIB header, and header-only (no pixels)
      expect(hasBmpHeader(VALID_BMP_BYTES.subarray(0, 2))).toBe(false);
      expect(hasBmpHeader(VALID_BMP_BYTES.subarray(0, 25))).toBe(false);
      expect(hasBmpHeader(VALID_BMP_BYTES.subarray(0, 40))).toBe(false);
      expect(hasBmpHeader(VALID_BMP_BYTES.subarray(0, 53))).toBe(false);
      expect(hasBmpHeader(VALID_BMP_BYTES.subarray(0, 54))).toBe(false);
      expect(imageMime(VALID_BMP_BYTES.subarray(0, 54))).toBeNull();

      // Non-zero reserved byte
      const badReserved = new Uint8Array(VALID_BMP_BYTES);
      badReserved[6] = 0x01;
      expect(hasBmpHeader(badReserved)).toBe(false);

      // Invalid DIB header size
      const badDib = new Uint8Array(VALID_BMP_BYTES);
      new DataView(badDib.buffer).setUint32(14, 99, true);
      expect(hasBmpHeader(badDib)).toBe(false);

      // bfOffBits pointing past end of buffer
      const badOffset = new Uint8Array(VALID_BMP_BYTES);
      new DataView(badOffset.buffer).setUint32(10, 500, true);
      expect(hasBmpHeader(badOffset)).toBe(false);
    });

    it('rejects truncated PE headers and bare DOS MZ executables as confirmed PE', () => {
      // Bare 2-byte MZ, truncated DOS header, DOS header without PE\0\0, PE\0\0 without COFF header
      expect(hasPeHeader(VALID_PE_BYTES.subarray(0, 2))).toBe(false);
      expect(hasPeHeader(VALID_PE_BYTES.subarray(0, 60))).toBe(false);
      expect(hasPeHeader(VALID_PE_BYTES.subarray(0, 64))).toBe(false);
      expect(hasPeHeader(VALID_PE_BYTES.subarray(0, 68))).toBe(false);
      expect(hasPeHeader(VALID_PE_BYTES.subarray(0, 87))).toBe(false);

      // e_lfanew below 0x40 or above MAX_PE_HEADER_OFFSET
      const lowOffset = new Uint8Array(VALID_PE_BYTES);
      new DataView(lowOffset.buffer).setUint32(0x3c, 0x20, true);
      expect(hasPeHeader(lowOffset)).toBe(false);

      const hugeOffset = new Uint8Array(VALID_PE_BYTES);
      new DataView(hugeOffset.buffer).setUint32(0x3c, MAX_PE_HEADER_OFFSET + 4, true);
      expect(hasPeHeader(hugeOffset)).toBe(false);

      // Pure 16-bit DOS MZ stub (no PE\0\0 header) must not match confirmed PE or critical finding
      const dosStub = new Uint8Array(128);
      dosStub[0] = 0x4d;
      dosStub[1] = 0x5a;
      new DataView(dosStub.buffer).setUint32(0x3c, 0x40, true);
      expect(hasPeHeader(dosStub)).toBe(false);
      expect(matchSignature(dosStub)).toBeNull();
      expect(findIssues(bytesToLatin1(dosStub), 1, 'Base64', 'binary')).toEqual([]);
    });
  });

  describe('valid BMP and PE fixtures', () => {
    it('identifies valid BMP fixtures and emits CTF image hints', async () => {
      for (const fixture of [VALID_BMP_BYTES, VALID_OS2_BMP_BYTES]) {
        expect(hasBmpHeader(fixture)).toBe(true);
        expect(isBmp(fixture)).toBe(true);
        expect(imageMime(fixture)).toBe('image/bmp');
        expect(matchSignature(fixture)?.extension).toBe('bmp');
      }

      const bmpText = bytesToLatin1(VALID_BMP_BYTES);
      const id = await identify(bmpText);
      expect(id?.matches[0]?.name).toBe('BMP image');
      expect(id?.matches[0]?.confidence).toBe(0.97);

      const baked = await bake(bmpText, { id: 'bmp', name: 'bmp', steps: [] });
      expect(baked.outputType).toBe('image');

      const ctfReport = await hints(bmpText);
      const imageHints = ctfReport.hints.filter((h) => h.id.startsWith('image-'));
      expect(imageHints.some((h) => h.id.startsWith('image-extract-lsb-'))).toBe(true);
      expect(imageHints.some((h) => h.id.startsWith('image-view-bit-plane-'))).toBe(true);
    });

    it('identifies valid PE fixtures across matchSignature, identify, detect, and analyse', async () => {
      for (const fixture of [VALID_PE_BYTES, VALID_PE_AT_0X80]) {
        expect(hasPeHeader(fixture)).toBe(true);
        expect(matchSignature(fixture)?.extension).toBe('exe');
      }

      const peText = bytesToLatin1(VALID_PE_BYTES);
      const id = await identify(peText);
      expect(id?.matches[0]?.name).toBe('Windows executable (PE/MZ)');
      expect(id?.matches[0]?.confidence).toBe(0.97);

      const directCandidates = await detect(peText);
      expect(directCandidates.some((c) => c.steps[0]?.opId === 'parse-pe')).toBe(true);

      const peB64 = Buffer.from(VALID_PE_BYTES).toString('base64');
      const report = await analyse(peB64);
      const execFinding = report.findings.find((f) => f.id === 'embedded-executable');
      expect(execFinding?.severity).toBe('critical');
      expect(execFinding?.reference).toBe('CWE-506');
      expect(execFinding?.evidence).toBe('MZ (Windows PE)');
    });
  });

  describe('nonzero offset candidate matching', () => {
    it('validates BMP and PE headers relative to the candidate offset', async () => {
      const offset = 16;
      const paddedBmp = withPrefix(offset, VALID_BMP_BYTES);
      expect(hasBmpHeader(paddedBmp, 0)).toBe(false);
      expect(hasBmpHeader(paddedBmp, offset)).toBe(true);
      expect(matchSignature(paddedBmp, offset)?.extension).toBe('bmp');

      const paddedPe = withPrefix(offset, VALID_PE_AT_0X80);
      expect(hasPeHeader(paddedPe, 0)).toBe(false);
      expect(hasPeHeader(paddedPe, offset)).toBe(true);
      expect(matchSignature(paddedPe, offset)?.extension).toBe('exe');

      const bmpScan = await bake(Buffer.from(paddedBmp).toString('hex'), {
        id: 'scan-bmp',
        name: 'scan-bmp',
        steps: [
          { uid: 's0', opId: 'from-hex', disabled: false, args: [] },
          { uid: 's1', opId: 'scan-embedded-files', disabled: false, args: [] },
        ],
      });
      expect(bmpScan.output).toContain('0x00000010  BMP image');

      const peScan = await bake(Buffer.from(paddedPe).toString('hex'), {
        id: 'scan-pe',
        name: 'scan-pe',
        steps: [
          { uid: 's0', opId: 'from-hex', disabled: false, args: [] },
          { uid: 's1', opId: 'scan-embedded-files', disabled: false, args: [] },
        ],
      });
      expect(peScan.output).toContain('0x00000010  Windows executable (PE/MZ)');

      const falseScan = await bake(`prefix ${bmwSentence} ${mzOrderText}`, {
        id: 'scan-text',
        name: 'scan-text',
        steps: [{ uid: 's1', opId: 'scan-embedded-files', disabled: false, args: [] }],
      });
      expect(falseScan.output).toBe('(no file signatures found)');
    });
  });

  describe('existing ELF and Mach-O handling', () => {
    it('preserves ELF and Mach-O signature matching and embedded-executable findings', async () => {
      expect(matchSignature(VALID_ELF_BYTES)?.extension).toBe('elf');
      expect(matchSignature(VALID_MACHO_BE64_BYTES)?.extension).toBe('macho');
      expect(matchSignature(VALID_MACHO_LE64_BYTES)?.extension).toBe('macho');

      const elfFindings = findIssues(bytesToLatin1(VALID_ELF_BYTES), 1, 'Base64', 'binary');
      expect(elfFindings.find((f) => f.id === 'embedded-executable')?.evidence).toBe('\\x7fELF');

      for (const fixture of [VALID_MACHO_LE64_BYTES, VALID_MACHO_BE64_BYTES]) {
        const machoFindings = findIssues(bytesToLatin1(fixture), 1, 'Base64', 'binary');
        expect(machoFindings.find((f) => f.id === 'embedded-executable')?.evidence).toBe('Mach-O');
      }

      const elfReport = await analyse(Buffer.from(VALID_ELF_BYTES).toString('base64'));
      expect(elfReport.findings.find((f) => f.id === 'embedded-executable')?.severity).toBe(
        'critical',
      );
    });

    it('rejects partial Mach-O prefixes that are not full magic values', () => {
      const partial = hexToBytes('cffa0000');
      expect(matchSignature(partial)).toBeNull();
      expect(fileSignatureOf(bytesToLatin1(partial))).toBeNull();
      expect(findIssues(bytesToLatin1(partial), 1, 'Base64', 'binary')).toEqual([]);
    });
  });
});
