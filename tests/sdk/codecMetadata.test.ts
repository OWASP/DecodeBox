import { describe, expect, it } from 'vitest';
import { INVERSES, rewrap } from '../../src/engine/core/rewrap';
import { codecDirections, codecModeArgument } from '../../src/sdk/codecMetadata';
import sdk from '../../src/sdk/index';

describe('SDK codec catalogue', () => {
  it.each([
    ['to-base64', 'encode'],
    ['from-base64', 'decode'],
    ['to-uuencode', 'encode'],
    ['from-uuencode', 'decode'],
    ['encode-netbios-name', 'encode'],
    ['decode-netbios-name', 'decode'],
    ['escape-string', 'encode'],
    ['unescape-string', 'decode'],
    ['json-escape', 'encode'],
    ['json-unescape', 'decode'],
    ['gzip', 'encode'],
    ['gunzip', 'decode'],
    ['php-serialize', 'encode'],
    ['php-deserialize', 'decode'],
    ['cbor-encode', 'encode'],
    ['cbor-decode', 'decode'],
    ['to-base92', 'encode'],
    ['from-base92', 'decode'],
    ['pem-to-jwk', 'decode'],
    ['jwk-to-pem', 'encode'],
    ['mime-decoding', 'decode'],
    ['from-utf16le', 'decode'],
    ['lznt1-decompress', 'decode'],
    ['xpress-decompress', 'decode'],
  ] as const)('classifies %s as %s', (id, direction) => {
    expect(codecDirections(sdk.getOperation(id)!)).toEqual([direction]);
  });

  it.each([
    ['parity-bit', 'Direction'],
    ['text-encoding-brute-force', 'Mode'],
  ])('uses the direction argument of %s', (id, name) => {
    const operation = sdk.getOperation(id)!;

    expect(codecDirections(operation)).toEqual(['encode', 'decode']);
    expect(codecModeArgument(operation)?.name).toBe(name);
  });

  it('exposes consistent metadata and a usable selector for every two-way codec', () => {
    for (const operation of sdk.listOperations()) {
      const { id, codec } = operation;
      expect(sdk.getOperation(id)?.codec, id).toEqual(codec);
      if (!codec) continue;

      expect(codec.directions.length, id).toBeGreaterThan(0);
      expect(new Set(codec.directions).size, id).toBe(codec.directions.length);
      if (codec.directions.length === 1) continue;

      const selector = codecModeArgument(operation);
      expect(selector?.type, id).toBe('option');
      expect(selector?.options?.map((value) => value.toLowerCase()), id)
        .toEqual(expect.arrayContaining(codec.directions));
    }
  });

  it('omits unrelated transformations, hashes, analysis and inspection operations', () => {
    for (const id of [
      'text-integer',
      'ecdsa-signature-conversion',
      'to-upper-case',
      'from-unix-timestamp',
      'sha-256',
      'remove-ansi-escape-codes',
      'show-base64-offsets',
      'jwt-decode',
      'list-zip',
      'parse-asn1',
      'rsa-encrypt',
    ]) {
      expect(codecDirections(sdk.getOperation(id)!), id).toEqual([]);
    }
  });

  it('only pairs codecs with registered inverses in the opposite direction', () => {
    const operations = sdk.listOperations();
    for (const operation of operations) {
      for (const direction of codecDirections(operation)) {
        const inverse = rewrap(
          [{ uid: 'test', opId: operation.id, args: operation.args, disabled: false }],
          operations, () => 'partner',
        );
        const partner = INVERSES[operation.id]?.op;
        expect(inverse.ok, operation.id).toBe(Boolean(partner));
        if (inverse.ok) {
          expect(inverse.steps[0]!.opId).toBe(partner);
          expect(codecDirections(sdk.getOperation(partner!)!), operation.id)
            .toContain(direction === 'encode' ? 'decode' : 'encode');
        }
      }
    }
  });

  it('does not require a registered inverse to classify an operation', () => {
    for (const [id, direction] of [
      ['to-nato', 'encode'],
      ['from-utf16le', 'decode'],
      ['lznt1-decompress', 'decode'],
      ['xpress-decompress', 'decode'],
      ['mime-decoding', 'decode'],
    ] as const) {
      expect(INVERSES[id], id).toBeUndefined();
      expect(codecDirections(sdk.getOperation(id)!)).toEqual([direction]);
    }
  });

  it('returns detached direction metadata from public operation definitions', () => {
    const first = sdk.getOperation('to-base64')!;

    const listed = sdk.listOperations().find((operation) => operation.id === 'to-base64')!;
    first.codec!.directions.push('decode');
    listed.codec!.directions.length = 0;

    expect(codecDirections(sdk.getOperation('to-base64')!)).toEqual(['encode']);
    expect(codecDirections(sdk.listOperations().find(
      (operation) => operation.id === 'to-base64',
    )!)).toEqual(['encode']);
  });
});
