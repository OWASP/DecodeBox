import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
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
  const env = { ...process.env, DECODEBOX_DEBUG: '' };
  const invoke = (name, source, input = '', options = []) => spawnSync(
    command, [...args, name, source, '--json', ...options],
    { cwd, env, input, encoding: 'utf8', timeout: 20_000 },
  );
  function checkInputs(name, input, options) {
    writeFileSync(join(cwd, 'sample'), input);
    const file = invoke(name, 'sample', '', options);
    const piped = invoke(name, '-', input, options);
    assert.equal(file.status, 0, file.stderr);
    assert.equal(piped.status, 0, piped.stderr);
    assert.equal(file.stderr + piped.stderr, '');
    assert.equal(piped.stdout, file.stdout);
    return JSON.parse(file.stdout);
  }
  assert.equal(checkInputs('analyse', 'https://example.org').indicatorCounts.url, 1);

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

  const encoded = 'SGVsbG8=';
  const candidates = await sdk.detect(Buffer.from(encoded));
  assert.deepEqual(checkInputs('detect', encoded).candidates,
    candidates.map(({ id, confidence }) => ({ id, confidence })));

  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  const identification = await sdk.identify(png);
  assert.equal(identification.matches[0].name, 'PNG image');
  assert.deepEqual(checkInputs('identify', png), {
    schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId,
    matches: identification.matches.map(({ name, confidence }) => ({ name, confidence })),
  });

  const wrapped = Buffer.from('Hello, world!').toString('base64');
  const root = await sdk.autoDecode(Buffer.from(wrapped));
  const child = root.children[0];
  assert.equal(child.steps[0].opId, 'from-base64');
  assert.deepEqual(checkInputs('auto-decode', wrapped), {
    schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId,
    layers: [{ id: child.steps[0].opId, confidence: child.confidence }],
    termination: { reason: child.terminus.reason, complete: child.terminus.complete },
  });

  const recipe = [{ opId: 'from-base64' }, { opId: 'reverse' }];
  writeFileSync(join(cwd, 'recipe.json'), JSON.stringify(recipe));
  const recipeOptions = ['--recipe', 'recipe.json'];
  const { outputType, byteLength, completedOperations, output } = await sdk.bake(Buffer.from(encoded), recipe);
  assert.equal(output, 'olleH');
  assert.deepEqual(checkInputs('bake', encoded, [...recipeOptions, '--include-output']), {
    schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId,
    outputType, byteLength, completedOperations, output,
  });

  // Exhaust the SDK node budget and check that the installed command keeps the partial report.
  let id = 0;
  function nested(depth) {
    const value = depth ? Array.from({ length: 4 }, () => nested(depth - 1)).join(' ! ')
      : 'some interesting demo number ' + id++;
    return Buffer.from(value).toString('base64');
  }
  const large = nested(4);
  const partial = invoke('analyse', '-', large);
  assert.equal(partial.status, 4, partial.stderr);
  const report = JSON.parse(partial.stdout);
  assert.equal(report.truncated, true);
  const expected = await sdk.analyse(Buffer.from(large));
  assert.deepEqual(report.findings.map(f => f.id), expected.findings.map(f => f.id));

  mkdirSync(join(cwd, 'samples'));
  writeFileSync(join(cwd, 'samples', 'nested'), large);
  const batch = invoke('batch', 'samples');
  assert.equal(batch.status, 4, batch.stderr);
  const result = JSON.parse(batch.stdout);
  assert.equal(result.truncated, false);
  assert.equal(result.limitReached, null);
  assert.deepEqual(result.files, [{
    path: 'nested', status: 'success', truncated: true,
    findings: report.findings, indicatorCounts: report.indicatorCounts,
  }]);

  appendFileSync(join(pkg, 'dist/decodebox.mjs'), '\n');
  await assert.rejects(loadSdk(), /SHA-256/);
  for (const name of ['analyse', 'detect', 'identify', 'auto-decode', 'bake', 'batch']) {
    const corrupt = invoke(name, name === 'batch' ? 'samples' : '-', '', name === 'bake' ? recipeOptions : []);
    assert.equal(corrupt.status, 3);
    assert.equal(corrupt.stdout, '');
    assert.match(corrupt.stderr, /^DecodeBox SDK failed its integrity check\.\s*$/);
  }
});
