import { describe, expect, it } from 'vitest';
import { INVERSES, rewrap } from '../../src/engine/core/rewrap';
import { codecDirections, codecModeArgument } from '../../src/sdk/codecMetadata';
import sdk from '../../src/sdk/index';

describe('SDK codec catalogue', () => {
  it.each([
    ['to-base64', 'from-base64'],
    ['to-uuencode', 'from-uuencode'],
    ['encode-netbios-name', 'decode-netbios-name'],
    ['cbor-encode', 'cbor-decode'],
    ['php-serialize', 'php-deserialize'],
    ['escape-string', 'unescape-string'],
    ['json-escape', 'json-unescape'],
  ])('classifies %s and %s by direction', (encode, decode) => {
    expect(codecDirections(sdk.getOperation(encode)!)).toEqual(['encode']);
    expect(codecDirections(sdk.getOperation(decode)!)).toEqual(['decode']);
  });

  it.each([['parity-bit', 'Direction'], ['text-encoding-brute-force', 'Mode']])(
    'uses the direction option of %s', (id, name) => {
      const operation = sdk.getOperation(id)!;
      expect(codecModeArgument(operation)?.name).toBe(name);
      expect(codecDirections(operation)).toEqual(['encode', 'decode']);
    },
  );

  it('omits unrelated text, time, hash and inspection operations', () => {
    for (const id of ['to-upper-case', 'from-unix-timestamp', 'sha-256', 'remove-ansi-escape-codes', 'show-base64-offsets']) {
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
    for (const id of ['to-nato', 'from-utf16le', 'jwt-decode', 'mime-decoding']) {
      expect(codecDirections(sdk.getOperation(id)!)).toEqual([id === 'to-nato' ? 'encode' : 'decode']);
      expect(INVERSES[id]).toBeUndefined();
    }
  });
});
