import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import pin from '../sdk.json' with { type: 'json' };

test('the installed command runs offline and rejects a modified SDK', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'decodebox pack '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const npm = process.env.npm_execpath ?? (process.platform === 'win32'
    ? join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js') : null);
  const run = (args, dir) => execFileSync(npm ? process.execPath : 'npm',
    npm ? [npm, ...args] : args, { cwd: dir });
  const source = join(cwd, 'source');
  cpSync(new URL('../', import.meta.url), source, {
    recursive: true, filter: path => !/[/\\](dist|node_modules)$/.test(path),
  });
  run(['pack', '--silent', '--pack-destination', cwd], source);
  const tarball = readdirSync(cwd).find(name => name.endsWith('.tgz'));
  // An empty temp directory can inherit an unrelated npm project from its ancestors.
  run(['install', '--prefix', cwd, '--offline', '--no-save', '--ignore-scripts', tarball], cwd);

  const bin = join('node_modules', '.bin', 'decodebox');
  const [command, ...args] = process.platform === 'win32' ? ['cmd.exe', '/d', '/c', bin] : [bin];
  const input = 'https://example.org';
  writeFileSync(join(cwd, 'sample'), input);
  const env = { ...process.env, DECODEBOX_DEBUG: '' };
  const analyse = (source, stdin = input) => spawnSync(
    command, [...args, 'analyse', source, '--json'],
    { cwd, env, input: stdin, encoding: 'utf8', timeout: 20_000 },
  );
  const fromFile = analyse('sample');
  assert.equal(fromFile.status, 0, fromFile.stderr);
  assert.equal(JSON.parse(fromFile.stdout).indicatorCounts.url, 1);
  const piped = analyse('-');
  assert.equal(piped.status, 0, piped.stderr);
  assert.equal(piped.stdout, fromFile.stdout);

  const pkg = join(cwd, 'node_modules/decodebox-cli');
  for (const file of ['LICENSE', 'NOTICE', 'sdk.json']) {
    assert.deepEqual(readFileSync(join(pkg, file)), readFileSync(new URL('../' + file, import.meta.url)));
  }
  const { loadSdk } = await import(pathToFileURL(join(pkg, 'sdk.mjs')).href);
  const sdk = await loadSdk();
  assert.equal(sdk.buildId, pin.sourceCommit.slice(0, 12));
  assert.equal(sdk.engineVersion, pin.engineVersion);
  assert.ok(sdk.capabilities().maxInputLength > 0);
  assert.deepEqual((await sdk.analyse('')).findings, []);

  // Exhaust the SDK node budget and check that the installed command keeps the partial report.
  let id = 0;
  function nested(depth) {
    const value = depth ? Array.from({ length: 4 }, () => nested(depth - 1)).join(' ! ')
      : 'some interesting demo number ' + id++;
    return Buffer.from(value).toString('base64');
  }
  const large = nested(4);
  const partial = analyse('-', large);
  assert.equal(partial.status, 4, partial.stderr);
  const report = JSON.parse(partial.stdout);
  assert.equal(report.truncated, true);
  const expected = await sdk.analyse(Buffer.from(large));
  assert.deepEqual(report.findings.map(f => f.id), expected.findings.map(f => f.id));

  appendFileSync(join(pkg, 'dist/decodebox.mjs'), '\n');
  await assert.rejects(loadSdk(), /SHA-256/);
  const corrupt = analyse('-');
  assert.equal(corrupt.status, 3);
  assert.equal(corrupt.stdout, '');
  assert.match(corrupt.stderr, /^DecodeBox SDK failed its integrity check\.\s*$/);
});
