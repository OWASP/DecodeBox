import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import test, { after } from 'node:test';
import { pathToFileURL } from 'node:url';
import pkg from '../package.json' with { type: 'json' };
import pin from '../sdk.json' with { type: 'json' };

const temp = mkdtempSync(join(tmpdir(), 'decodebox analyse '));
after(() => rmSync(temp, { recursive: true, force: true }));

function copyCli(name) {
  const cwd = join(temp, name);
  cpSync(new URL('../', import.meta.url), cwd, {
    recursive: true, filter: path => !/[/\\](dist|node_modules)$/.test(path),
  });
  return cwd;
}

// Build a copy, so plain `node --test` works in a fresh checkout without dist/.
const built = copyCli('built');
execFileSync(process.execPath, ['build.mjs'], { cwd: built });
const { loadSdk } = await import(pathToFileURL(join(built, 'sdk.mjs')).href);
const sdk = await loadSdk();
const cli = join(built, 'decodebox.mjs');
const stdin = ['analyse', '-', '--json'];
const base64 = value => Buffer.from(value).toString('base64');

function spawnCli(args, input = '', { bin = cli, node = [], debug = '' } = {}) {
  return spawnSync(process.execPath, [...node, bin, ...args], {
    input, encoding: 'utf8', timeout: 30_000, env: { ...process.env, DECODEBOX_DEBUG: debug },
  });
}

function run(args, input, status = 0, options) {
  const result = spawnCli(args, input, options);
  assert.equal(result.status, status, result.error?.message ?? result.stderr);
  if (status === 2 || status === 3) {
    assert.equal(result.stdout, '');
    assert.ok(result.stderr);
    return result.stderr;
  }
  assert.equal(result.stderr, '');
  return JSON.parse(result.stdout);
}

test('file and stdin reports match a direct SDK call and keep nested paths', async () => {
  const file = join(temp, 'sample file');
  const input = base64(base64('Visit hxxps://example[.]org/help for more information'));
  writeFileSync(file, input);
  const { findings: [finding] } = await sdk.analyse(Buffer.from(input));
  const report = run(stdin, input);
  assert.deepEqual(run(['analyse', file, '--json']), report);
  assert.deepEqual(report, {
    schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId, truncated: false,
    findings: [{
      id: 'defanged-ioc', severity: finding.severity, title: finding.title, depth: 2, path: finding.path,
    }],
    indicatorCounts: { url: 1, domain: 1 },
  });
});

test('reports a credential without writing its value to either stream', () => {
  const key = 'AKIAIOSFODNN7EXAMPLE'; // AWS's published example key
  const result = spawnCli(stdin, base64(`aws_access_key_id=${key}`));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).findings.map(({ id }) => id), ['cloud-credential']);
  assert.doesNotMatch(result.stdout + result.stderr, new RegExp(key));
});

test('accepts empty and binary input and counts indicators independently of findings', () => {
  assert.deepEqual(run(stdin).findings, []);
  const binary = Buffer.concat([Buffer.from([255, 0]), Buffer.from(' https://example.org')]);
  const report = run(stdin, binary);
  assert.deepEqual(report.findings, []);
  assert.deepEqual(report.indicatorCounts, { url: 1, domain: 1 });
});

test('rejects malformed commands and unreadable input without exposing arguments', () => {
  const dir = join(temp, 'private-dir');
  mkdirSync(dir);
  for (const args of [[], ['analyse', '-'], ['decode', '-', '--json'], [...stdin, 'extra'],
    [...stdin, '--unknown'], [...stdin, '--timeout'], [...stdin, '--timeout', '0'],
    [...stdin, '--timeout', '1.5'], [...stdin, '--timeout', '100000'],
    ['analyse', dir, '--json']]) {
    assert.doesNotMatch(run(args, '', 2), /private-|Error:|\n {4}at /);
  }
  assert.match(run(['analyse', 'missing/private-file', '--json'], '', 2),
    /^Cannot read input \(ENOENT\)\.\s*$/);
});

test('prints help and version on stdout', () => {
  const help = spawnCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: decodebox analyse/);
  assert.equal(help.stderr, '');
  const version = spawnCli(['--version']);
  assert.equal(version.status, 0);
  assert.equal(version.stdout,
    `decodebox-cli ${pkg.version} (SDK ${pin.engineVersion}, build ${sdk.buildId})\n`);
});

test('the byte limit applies to files and stdin and includes the exact boundary', () => {
  const limit = sdk.capabilities().maxInputLength;
  const result = spawnCli(stdin, Buffer.alloc(limit));
  assert.equal(result.stderr, '');
  const { truncated } = JSON.parse(result.stdout);
  assert.equal(typeof truncated, 'boolean');
  assert.equal(result.status, truncated ? 4 : 0);

  const oversized = Buffer.alloc(limit + 1);
  assert.match(run(stdin, oversized, 2), /limit/i);
  const file = join(temp, 'oversized');
  writeFileSync(file, oversized);
  assert.match(run(['analyse', file, '--json'], '', 2), /limit/i);
});

test('a closed output pipe is a write failure, without a stack trace', async () => {
  const child = spawn(process.execPath, [cli, ...stdin], { timeout: 10_000 });
  const diagnostic = text(child.stderr);
  child.stdout.destroy();
  child.stdin.end('https://example.org');
  const [status] = await once(child, 'close');
  assert.equal(status, 3);
  assert.match(await diagnostic, /^Cannot write report\.\s*$/);
});

test('makes no network requests', () => {
  const offline = 'data:text/javascript,' + encodeURIComponent(
    "import net from 'node:net';" +
    "globalThis.fetch = () => { throw Error('network'); };" +
    "net.Socket.prototype.connect = () => { throw Error('network'); };",
  );
  const input = base64('Visit https://example.org');
  assert.deepEqual(run(stdin, input, 0, { node: ['--import', offline] }), run(stdin, input));
});

test('explains a missing SDK build', () => {
  const bin = join(copyCli('unbuilt'), 'decodebox.mjs');
  assert.match(run(stdin, '', 3, { bin }), /^DecodeBox SDK is missing\. Run npm run build/);
});

test('reports SDK failures, crashes and hangs as exit 3 without leaking details', () => {
  const cwd = copyCli('fake');
  const bin = join(cwd, 'decodebox.mjs');
  const crash = "setImmediate(() => { throw Error('secret'); });";
  function check(load, analyse, message, args = stdin) {
    writeFileSync(join(cwd, 'sdk.mjs'), `export async function loadSdk() {
      ${load}
      return { capabilities: () => ({ maxInputLength: 10 }), analyse() { ${analyse} } };
    }`);
    assert.equal(run(args, 'input', 3, { bin }).trim(), message);
  }
  check("throw Error('secret');", '', 'DecodeBox SDK could not be loaded.');
  check('', 'for (;;) {}', 'Analysis timed out after 1 s.', [...stdin, '--timeout', '1']);
  check('', 'process.exit();', 'Analysis failed (WORKER_EXIT).');
  check('', 'return new Promise(() => {});', 'Analysis failed (WORKER_EXIT).');
  check('', `${crash} return new Promise(() => {});`, 'Analysis failed.');
  check('', "throw Object.assign(Error('secret'), { code: 'BROKEN' });",
    'Analysis failed (BROKEN).');
  assert.match(run(stdin, 'input', 3, { bin, debug: '1' }), /secret[^]*\n {4}at /);
});

test('a worker crash while waiting for stdin is an analysis failure', async () => {
  const cwd = copyCli('crash');
  writeFileSync(join(cwd, 'sdk.mjs'), `export const loadSdk = async () => ({
    capabilities() {
      setTimeout(() => { throw Error('secret'); }, 50);
      return { maxInputLength: 10 };
    },
  });`);
  const child = spawn(process.execPath, [join(cwd, 'decodebox.mjs'), ...stdin], {
    timeout: 20_000, env: { ...process.env, DECODEBOX_DEBUG: '' },
  });
  const diagnostic = text(child.stderr);
  // Keep stdin open. The worker failure must end the command on its own.
  const [status] = await once(child, 'close');
  assert.equal(status, 3);
  assert.match(await diagnostic, /^Analysis failed\.\s*$/);
});
