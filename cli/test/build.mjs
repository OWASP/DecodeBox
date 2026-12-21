import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'decodebox build '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync(new URL('../', import.meta.url), cwd, {
    recursive: true, filter: path => !/[/\\](dist|node_modules)$/.test(path),
  });
  const build = (response, ...args) => spawnSync(process.execPath, [
    '--import', 'data:text/javascript,globalThis.fetch=async()=>' + encodeURIComponent(response),
    'build.mjs', ...args,
  ], { cwd, encoding: 'utf8', timeout: 10_000 });

  return { cwd, build };
}

test('offline builds and verified local snapshots do not depend on the live endpoint', t => {
  const { build } = fixture(t);
  const moved = 'new Response("changed")';
  const clean = build(moved);
  assert.equal(clean.status, 0, clean.stderr);
  const local = build(moved, '--snapshot', '--from', 'dist/decodebox.mjs');
  assert.equal(local.status, 0, local.stderr);
  const invalid = build(moved, '--snapshot', '--from', 'sdk.mjs');
  assert.match(invalid.stderr, /SHA-256/);
  assert.equal(build(moved).status, 0);
});

test('changed, interrupted and oversized responses leave the previous snapshot intact', t => {
  const { cwd, build } = fixture(t);
  const snapshot = join(cwd, 'vendor/decodebox.mjs.gz');
  const original = readFileSync(snapshot);
  for (const [response, error] of [
    ['new Response("changed")', /SHA-256/],
    ['new Response(new ReadableStream({start(c){c.error(Error("interrupted"))}}))', /Error: interrupted/],
    ['new Response("",{headers:{"content-length":"8388609"}})', /8 MiB/],
    ['new Response(new Uint8Array(8388609))', /8 MiB/],
  ]) {
    const result = build(response, '--snapshot');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, error);
    assert.deepEqual(readFileSync(snapshot), original);
  }
});

test('failed replacement removes the temporary file', t => {
  const { cwd, build } = fixture(t);
  mkdirSync(join(cwd, 'dist/decodebox.mjs'), { recursive: true });
  assert.notEqual(build('null').status, 0);
  assert.deepEqual(readdirSync(join(cwd, 'dist')), ['decodebox.mjs']);
});
