import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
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

test('monitoring warns on a new build ID but refreshing still enforces the pin', t => {
  const { cwd, build } = fixture(t);
  const manifest = join(cwd, 'sdk.json');
  const snapshot = join(cwd, 'vendor/decodebox.mjs.gz');
  const original = readFileSync(snapshot);
  const pin = readFileSync(manifest, 'utf8');
  const { sourceCommit, sha256 } = JSON.parse(pin);
  const response = 'new Response((await import("node:fs")).readFileSync("dist/decodebox.mjs"))';
  assert.equal(build('null').status, 0);
  const match = build(response, '--check');
  assert.equal(match.status, 0, match.stderr);
  assert.doesNotMatch(match.stdout + match.stderr, /::warning/);

  const file = join(cwd, 'dist/decodebox.mjs');
  const changed = readFileSync(file, 'utf8').replace(sourceCommit.slice(0, 12), 'abcdef123456');
  writeFileSync(file, changed);
  const observed = createHash('sha256').update(changed).digest('hex');
  assert.notEqual(observed, sha256);
  const check = build(response, '--check');
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout + check.stderr, new RegExp(`::warning::.*${sha256}.*${observed}`));
  assert.equal(readFileSync(manifest, 'utf8'), pin);
  assert.deepEqual(readFileSync(snapshot), original);

  const refresh = build(response, '--snapshot');
  assert.notEqual(refresh.status, 0);
  assert.match(refresh.stderr, /SHA-256/);
  assert.equal(readFileSync(manifest, 'utf8'), pin);
  assert.deepEqual(readFileSync(snapshot), original);
});

test('monitoring fails on network and HTTP errors', t => {
  const { build } = fixture(t);
  for (const response of ['Promise.reject(Error("offline"))', 'new Response(null,{status:503})']) {
    const result = build(response, '--check');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /offline|HTTP 503/);
    assert.doesNotMatch(result.stdout + result.stderr, /::warning/);
  }
});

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

test('download rejects any URL but the archive of the pinned version', t => {
  const { cwd, build } = fixture(t);
  const manifest = join(cwd, 'sdk.json');
  const pin = JSON.parse(readFileSync(manifest, 'utf8'));
  for (const change of [
    { url: 'https://decodebox.owasp.org/sdk/decodebox.mjs' },
    { url: pin.url.replace(pin.engineVersion, '0.3.0') },
    { url: pin.url.replace('https:', 'http:') },
    { url: pin.url.replace('decodebox.owasp.org', 'example.com') },
    { url: `${pin.url}?v=1` },
    { engineVersion: '0.4.1', url: pin.url.replace(pin.engineVersion, '0.4.1') },
  ]) {
    writeFileSync(manifest, JSON.stringify({ ...pin, ...change }));
    for (const args of [['--check'], ['--snapshot']]) {
      const result = build('Promise.reject(Error("should not fetch"))', ...args);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Unexpected SDK URL/);
    }
  }
});

test('failed replacement removes the temporary file', t => {
  const { cwd, build } = fixture(t);
  mkdirSync(join(cwd, 'dist/decodebox.mjs'), { recursive: true });
  assert.notEqual(build('null').status, 0);
  assert.deepEqual(readdirSync(join(cwd, 'dist')), ['decodebox.mjs']);
});

test('read-only destination on Windows succeeds only when bytes already match', {
  skip: process.platform !== 'win32',
}, t => {
  const { cwd, build } = fixture(t);
  const file = join(cwd, 'dist/decodebox.mjs');
  assert.equal(build('null').status, 0);
  chmodSync(file, 0o444);
  try {
    const same = build('null');
    assert.equal(same.status, 0, same.stderr);
    assert.deepEqual(readdirSync(join(cwd, 'dist')), ['decodebox.mjs']);

    chmodSync(file, 0o666);
    writeFileSync(file, 'different');
    chmodSync(file, 0o444);
    const different = build('null');
    assert.notEqual(different.status, 0);
    assert.equal(readFileSync(file, 'utf8'), 'different');
    assert.deepEqual(readdirSync(join(cwd, 'dist')), ['decodebox.mjs']);
  } finally {
    chmodSync(file, 0o666);
  }
});
