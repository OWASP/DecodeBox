import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('only the pinned SDK passes verification and loads offline', async () => {
  const { loadSdk, verify, sdkFile } = await import('../sdk.mjs');
  const bytes = await readFile(sdkFile);
  bytes[0] ^= 1;
  assert.throws(() => verify(bytes), /SHA-256/);
  const sdk = await loadSdk();
  assert.equal(sdk.buildId, '23a0d2115b5c');
  assert.ok(sdk.capabilities().maxInputLength > 0);
});
