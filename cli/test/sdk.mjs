import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import pin from '../sdk.json' with { type: 'json' };
import { sdkByteLimit, verify } from '../sdk.mjs';

test('the SDK pin rejects a one-byte change', async () => {
  const bytes = gunzipSync(await readFile(new URL('../vendor/decodebox.mjs.gz', import.meta.url)));
  verify(bytes);
  bytes[0] ^= 1;
  assert.throws(() => verify(bytes), { code: 'SDK_INTEGRITY' });
  assert.match(pin.sourceCommit, /^[0-9a-f]{40}$/);
});

test('loadSdk rejects an SDK file larger than 8 MiB', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'decodebox sdk '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync(new URL('../', import.meta.url), cwd, {
    recursive: true, filter: path => !/[/\\](dist|node_modules)$/.test(path),
  });
  mkdirSync(join(cwd, 'dist'), { recursive: true });
  writeFileSync(join(cwd, 'dist/decodebox.mjs'), Buffer.alloc(sdkByteLimit + 1));
  const { loadSdk } = await import(pathToFileURL(join(cwd, 'sdk.mjs')).href);
  await assert.rejects(loadSdk(), /8 MiB/);
});
