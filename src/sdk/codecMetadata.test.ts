import { describe, expect, it } from 'vitest';
import { codecDirections, codecModeArgument } from './codecMetadata';
import sdk from './index';

describe('SDK codec catalogue', () => {
  it.each([
    ['to-base64', 'encode'],
    ['from-base64', 'decode'],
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

  it.each([
    'text-integer',
    'ecdsa-signature-conversion',
  ])('supports bidirectional codecs without a direction argument: %s', (id) => {
    const operation = sdk.getOperation(id)!;

    expect(codecDirections(operation)).toEqual(['encode', 'decode']);
    expect(codecModeArgument(operation)).toBeUndefined();
  });

  it('omits unrelated transformations, hashes, analysis and inspection operations', () => {
    for (const id of [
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

  it('does not require a registered inverse to classify an operation', () => {
    for (const [id, direction] of [
      ['from-utf16le', 'decode'],
      ['lznt1-decompress', 'decode'],
      ['xpress-decompress', 'decode'],
      ['mime-decoding', 'decode'],
    ] as const) {
      expect(codecDirections(sdk.getOperation(id)!)).toEqual([direction]);
    }
  });

  it('returns detached direction metadata from public operation definitions', () => {
    const first = sdk.getOperation('to-base64')!;

    first.codec!.directions.push('decode');

    expect(codecDirections(sdk.getOperation('to-base64')!)).toEqual(['encode']);
    expect(codecDirections(sdk.listOperations().find(
      (operation) => operation.id === 'to-base64',
    )!)).toEqual(['encode']);
  });
});
