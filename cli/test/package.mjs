import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import pin from '../sdk.json' with { type: 'json' };

test('the packed SDK installs offline and rejects local modifications', async t => {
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
  appendFileSync(join(pkg, 'dist/decodebox.mjs'), '\n');
  await assert.rejects(loadSdk(), /SHA-256/);
});
