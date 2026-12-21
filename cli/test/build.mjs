import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('a clean build works after the public endpoint moves and rejects a changed snapshot', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'decodebox build '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync(new URL('../', import.meta.url), cwd, {
    recursive: true, filter: path => !/[/\\](dist|node_modules)$/.test(path),
  });
  const build = (response, ...args) => spawnSync(process.execPath, [
    '--import', 'data:text/javascript,globalThis.fetch=async()=>' + encodeURIComponent(response),
    'build.mjs', ...args,
  ], { cwd, encoding: 'utf8', timeout: 10_000 });

  const moved = 'new Response("changed")';
  const clean = build(moved);
  assert.equal(clean.status, 0, clean.stderr);
  const snapshot = join(cwd, 'vendor/decodebox.mjs.gz');
  const original = readFileSync(snapshot);
  const changed = build(moved, '--snapshot');
  assert.notEqual(changed.status, 0);
  assert.match(changed.stderr, /SHA-256/);
  assert.deepEqual(readFileSync(snapshot), original);
  const broken = 'new Response(new ReadableStream({start(c){c.error(Error("interrupted"))}}))';
  const interrupted = build(broken, '--snapshot');
  assert.notEqual(interrupted.status, 0);
  assert.match(interrupted.stderr, /Error: interrupted/);
  assert.deepEqual(readFileSync(snapshot), original);
});
