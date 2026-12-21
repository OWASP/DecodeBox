import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

test('the packed SDK installs offline and rejects local modifications', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'decodebox pack '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const npm = process.env.npm_execpath;
  execFileSync(process.execPath, [npm, 'pack', '--silent', '--pack-destination', cwd]);
  const [tarball] = readdirSync(cwd);
  // An empty temp directory can inherit an unrelated npm project from its ancestors.
  execFileSync(process.execPath, [
    npm, 'install', '--prefix', cwd, '--offline', '--no-save', '--ignore-scripts', tarball,
  ], { cwd });

  const pkg = join(cwd, 'node_modules/decodebox-cli');
  const { loadSdk } = await import(pathToFileURL(join(pkg, 'sdk.mjs')).href);
  const sdk = await loadSdk();
  assert.deepEqual((await sdk.analyse('')).findings, []);
  appendFileSync(join(pkg, 'dist/decodebox.mjs'), '\n');
  await assert.rejects(loadSdk(), /SHA-256/);
});
