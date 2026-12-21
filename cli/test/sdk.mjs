import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import pin from '../sdk.json' with { type: 'json' };
import { verify } from '../sdk.mjs';

test('the SDK pin rejects a one-byte change', async () => {
  const bytes = gunzipSync(await readFile(new URL('../vendor/decodebox.mjs.gz', import.meta.url)));
  verify(bytes);
  bytes[0] ^= 1;
  assert.throws(() => verify(bytes), { code: 'SDK_INTEGRITY' });
  assert.match(pin.sourceCommit, /^[0-9a-f]{40}$/);
});
