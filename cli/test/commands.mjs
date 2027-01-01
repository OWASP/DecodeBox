import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import test, { after } from 'node:test';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import pkg from '../package.json' with { type: 'json' };
import pin from '../sdk.json' with { type: 'json' };

const temp = mkdtempSync(join(tmpdir(), 'decodebox cli '));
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
const analyse = ['analyse', '-', '--json'];
const detect = ['detect', '-', '--json'];
const identify = ['identify', '-', '--json'];
const autoDecode = ['auto-decode', '-', '--json'];
const emptyRecipe = join(temp, 'empty recipe.json');
writeFileSync(emptyRecipe, '[]');
const bake = ['bake', '-', '--json', '--recipe', emptyRecipe];
const detectionLimit = 512 * 1024;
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

const batch = directory => ['batch', directory, '--json'];
const batchDir = () => mkdtempSync(join(temp, 'batch '));

test('batch excludes its redirected report before counting files and checking for truncation', async () => {
  for (const name of ['a.json', 'z.json']) {
    const dir = batchDir();
    writeFileSync(join(dir, 'sample.txt'), 'https://example.org');
    const output = await open(join(dir, name), 'wx+');
    try {
      const result = spawnSync(process.execPath, [cli, ...batch(dir), '--max-files', '1'], {
        stdio: ['ignore', output.fd, 'pipe'], encoding: 'utf8', timeout: 10_000,
      });
      assert.equal(result.status, 0, result.stderr);
      const report = JSON.parse(await text(output.createReadStream({ start: 0, autoClose: false })));
      assert.deepEqual(report.files.map(file => file.path), ['sample.txt']);
      assert.equal(report.truncated, false);
    } finally {
      await output.close();
    }
  }
});

test('analyse and batch flag partial scans of input and decoded layers', () => {
  const dir = batchDir();
  const limit = 128 * 1024;
  const exact = Buffer.alloc(limit, 32);
  const over = Buffer.alloc(limit + 1, 32);
  const late = Buffer.from('log entry. '.repeat(24_000) + '\nhttps://example.org');
  const compressed = gzipSync(Buffer.from('a short line. '.repeat(10_000)));
  assert.equal(run(analyse, exact).truncated, false);
  for (const input of [over, late, compressed]) {
    assert.equal(run(analyse, input, 4).truncated, true);
  }
  writeFileSync(join(dir, 'a'), exact);
  writeFileSync(join(dir, 'b'), late);
  writeFileSync(join(dir, 'c'), compressed);
  const report = run(batch(dir), '', 4);
  assert.deepEqual(report.files.map(file => file.truncated), [false, true, true]);
  assert.equal(report.truncated, false);
  assert.equal(report.limitReached, null);
});

test('batch matches analyse, counts unreadable files and only truncates when skipping work', () => {
  const dir = batchDir();
  const args = [...batch(dir), '--max-files', '3'];
  const encoded = 'aHR0cHM6Ly9leGFtcGxlLm9yZw==';
  const hex = '48656c6c6f2c20776f726c6421';
  writeFileSync(join(dir, 'private.txt'), 'sensitive');
  writeFileSync(join(dir, 'data.hex'), hex);
  writeFileSync(join(dir, 'challenge.b64'), encoded);
  // chmod is ineffective under privileged CI users and differs across platforms.
  const denyRead = 'data:text/javascript,' + encodeURIComponent(`
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    const open = fs.open;
    fs.open = async (path, ...args) => {
      if (String(path).endsWith('private.txt')) throw Error('sensitive');
      return open(path, ...args);
    };
    syncBuiltinESMExports();
  `);
  const options = { node: ['--import', denyRead] };
  const expected = {
    schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId,
    truncated: false, limits: { maxFiles: 3 }, limitReached: null,
    summary: { attempted: 3, successful: 2, failed: 1 },
    files: [
      { path: 'challenge.b64', status: 'success', truncated: false, findings: [],
        indicatorCounts: { url: 1, domain: 1 } },
      { path: 'data.hex', status: 'success', truncated: false, findings: [], indicatorCounts: {} },
      { path: 'private.txt', status: 'error', error: { code: 'UNREADABLE_FILE' } },
    ],
  };
  assert.deepEqual(run(args, '', 4, options), expected);
  for (const [index, input] of [encoded, hex].entries()) {
    const { truncated, findings, indicatorCounts } = run(analyse, input);
    assert.deepEqual(expected.files[index], {
      path: expected.files[index].path, status: 'success', truncated, findings, indicatorCounts,
    });
  }
  writeFileSync(join(dir, 'z-extra-b.txt'), 'b');
  writeFileSync(join(dir, 'z-extra-a.txt'), 'a');
  assert.deepEqual(run(args, '', 4, options), { ...expected, truncated: true, limitReached: 'maxFiles' });
  const full = run(batch(dir), '', 4, options);
  assert.equal(full.files[3].status, 'success');
  assert.deepEqual(full.summary, { attempted: 5, successful: 4, failed: 1 });
  assert.equal(run(args, '', 4).summary.failed, 0);
});

test('batch recurses only on request and sorts relative paths before applying the limit', () => {
  const dir = batchDir();
  assert.deepEqual(run(batch(dir)).summary, { attempted: 0, successful: 0, failed: 0 });
  mkdirSync(join(dir, 'a'));
  writeFileSync(join(dir, 'z'), '');
  writeFileSync(join(dir, 'a', 'nested'), 'abc');
  writeFileSync(join(dir, 'a.txt'), 'def');
  assert.deepEqual(run(batch(dir)).files.map(f => f.path), ['a.txt', 'z']);
  const args = [...batch(dir), '--recursive', '--max-files'];
  assert.deepEqual(run([...args, '2'], '', 4).files.map(f => f.path), ['a.txt', 'a/nested']);
  assert.equal(run([...args, '3']).truncated, false);
});

test('batch skips symlinks and rejects a linked root', () => {
  const dir = batchDir();
  const other = batchDir();
  writeFileSync(join(other, 'secret'), 'secret');
  const link = join(dir, 'linked');
  symlinkSync(other, link, 'junction');
  if (process.platform !== 'win32') symlinkSync(join(other, 'secret'), join(dir, 'file'));
  assert.deepEqual(run([...batch(dir), '--recursive']).files, []);
  assert.match(run(batch(link), '', 2), /Cannot scan/);
  assert.match(run(batch(link + '/'), '', 2), /Cannot scan/);
  assert.match(run(batch(link + '/.'), '', 2), /Cannot scan/);
});

test('batch resolves symlink parents before .. when selecting the directory', {
  skip: process.platform === 'win32',
}, () => {
  const dir = batchDir();
  const other = batchDir();
  mkdirSync(join(other, 'nested'));
  symlinkSync(join(other, 'nested'), join(dir, 'link'));
  mkdirSync(join(dir, 'samples'));
  mkdirSync(join(other, 'samples'));
  writeFileSync(join(dir, 'samples', 'wrong.txt'), 'wrong');
  writeFileSync(join(other, 'samples', 'expected.txt'), 'https://example.org');

  const report = run(batch(dir + '/link/../samples'));
  assert.deepEqual(report.files.map(file => file.path), ['expected.txt']);
  assert.equal(report.files[0].indicatorCounts.url, 1);
});

test('batch returns a usable report when every file exceeds the input limit', () => {
  const dir = batchDir();
  writeFileSync(join(dir, 'large'), Buffer.alloc(4194305));
  const report = run(batch(dir), '', 4);
  assert.equal(report.truncated, false);
  assert.deepEqual(report.summary, { attempted: 1, successful: 0, failed: 1 });
  assert.deepEqual(report.files, [{ path: 'large', status: 'error', error: { code: 'INPUT_TOO_LARGE' } }]);
});

test('batch bounds discovery before selecting a sorted subset', () => {
  const many = 'data:text/javascript,' + encodeURIComponent(`
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    fs.opendir = async function* () {
      for (let i = 0; i < 10001; i++) yield { name: String(i), isFile: () => true };
    };
    syncBuiltinESMExports();
  `);
  assert.match(run(batch(batchDir()), '', 2, { node: ['--import', many] }), /scan limit/);
});

test('batch rejects invalid inputs and keeps directory options local to batch', () => {
  for (const args of [batch('-'), batch(emptyRecipe), batch(join(temp, 'missing')),
    ['batch', temp], [...analyse, '--recursive'], [...detect, '--max-files', '1'],
    [...batch(temp), '--max-depth', '1'], [...batch(temp), '--recipe', emptyRecipe],
    ...['0', '1.5', '1001', '-1'].map(count => [...batch(temp), '--max-files', count])]) {
    assert.doesNotMatch(run(args, '', 2), /private-|Error:/);
  }
});

test('file and stdin reports match a direct SDK call and keep nested paths', async () => {
  const file = join(temp, 'sample file');
  const input = base64(base64('Visit hxxps://example[.]org/help for more information'));
  writeFileSync(file, input);
  const { findings: [finding] } = await sdk.analyse(Buffer.from(input));
  const report = run(analyse, input);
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
  const result = spawnCli(analyse, base64(`aws_access_key_id=${key}`));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).findings.map(({ id }) => id), ['cloud-credential']);
  assert.doesNotMatch(result.stdout + result.stderr, new RegExp(key));
});

test('accepts empty and binary input and counts indicators independently of findings', () => {
  assert.deepEqual(run(analyse).findings, []);
  const binary = Buffer.concat([Buffer.from([255, 0]), Buffer.from(' https://example.org')]);
  const report = run(analyse, binary);
  assert.deepEqual(report.findings, []);
  assert.deepEqual(report.indicatorCounts, { url: 1, domain: 1 });
});

test('detect preserves SDK candidate order and scores, omitting labels and decoded data', async () => {
  const file = join(temp, 'detect sample');
  for (const [input, expectedId] of [
    [Buffer.from('SGVsbG8='), 'from-base64'],
    [Buffer.from('48656c6c6f20776f726c64'), 'from-hex'],
    [gzipSync('Hello from DecodeBox!'), 'gunzip'],
  ]) {
    const candidates = await sdk.detect(input);
    assert.ok(candidates.some(c => c.id === expectedId), expectedId);
    writeFileSync(file, input);
    const report = run(detect, input);
    assert.deepEqual(run(['detect', file, '--json', '--timeout', '30']), report);
    assert.deepEqual(report, {
      schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId,
      sampling: { limitBytes: detectionLimit, inputExceedsLimit: false },
      candidates: candidates.map(({ id, confidence }) => ({ id, confidence })),
    });
  }
});

test('detect preserves ties, duplicates and low scores without exposing SDK metadata', () => {
  const cwd = copyCli('candidates');
  const first = { id: 'z', confidence: 0.6212500000000001 };
  const expected = [first, { ...first, id: 'a' }, first, { id: 'weak', confidence: 0 }];
  writeFileSync(join(cwd, 'sdk.mjs'), `export const loadSdk = async () => ({
    engineVersion: 'test', buildId: 'test', capabilities: () => ({ maxInputLength: 10 }),
    detect: () => ${JSON.stringify(expected)}.map(c => ({
      ...c, format: 'private label', preview: 'private preview', steps: ['private'], evidence: ['private'],
    })),
  });`);
  assert.deepEqual(run(detect, 'private', 0, { bin: join(cwd, 'decodebox.mjs') }).candidates, expected);
});

test('detect returns a successful empty report for no matches, empty input and whitespace', () => {
  for (const input of ['!', '', ' \t\n']) {
    assert.deepEqual(run(detect, input), {
      schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId,
      sampling: { limitBytes: detectionLimit, inputExceedsLimit: false }, candidates: [],
    });
  }
});

test('the reported measurement limit agrees with the bundled SDK on both sides', () => {
  const prefix = 'aGkg'.repeat(detectionLimit / 4);
  const exact = run(detect, prefix);
  assert.deepEqual(exact.sampling, { limitBytes: detectionLimit, inputExceedsLimit: false });
  assert.ok(exact.candidates.some(c => c.id === 'from-base64'));
  // A non-alphabet byte must spoil the match just inside the prefix, but not outside.
  const inside = run(detect, prefix.slice(0, -1) + '!');
  assert.ok(!inside.candidates.some(c => c.id === 'from-base64'));
  const above = run(detect, prefix + '!');
  assert.deepEqual(above.sampling, { limitBytes: detectionLimit, inputExceedsLimit: true });
  assert.ok(above.candidates.some(c => c.id === 'from-base64'));
  assert.equal(run(detect, prefix.slice(1)).sampling.inputExceedsLimit, false);

  // UTF-8 byte length exceeds the boundary even though the character count does not.
  assert.equal(run(detect, 'é'.repeat(detectionLimit / 2 + 1)).sampling.inputExceedsLimit, true);
});

test('detect passes the full input to the SDK beyond the measurement prefix', () => {
  // The SDK checks IPv4 notation on the original input, beyond the measurement prefix.
  const input = Buffer.from(' '.repeat(detectionLimit) + '0x7f000001');
  const report = run(detect, input);
  assert.ok(report.sampling.inputExceedsLimit);
  assert.ok(report.candidates.some(c => c.id === 'ipv4-hexadecimal'));
});

test('identify matches the bundled SDK on files and stdin without exposing input or salts', async () => {
  const file = join(temp, 'private-identify-file');
  const hex = '0123456789abcdef0123456789abcdef';
  const salt = 'PRIVATE_IDENTIFY_SALT';
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  for (const [value, firstMatch, minMatches = 1] of [
    [png, 'PNG image'],
    [hex, 'MD5', 2],
    ['550e8400-e29b-41d4-a716-446655440000', 'UUID'],
    [hex + ':' + salt, 'MD5 with a salt', 2],
    [salt + ':' + hex, 'MD5 with a salt', 2],
    [Buffer.from([0xff, 0x00, 0xfe]), undefined, 0],
    ['', undefined, 0],
    [' \t\n', undefined, 0],
    ['abc', undefined, 0],
  ]) {
    const bytes = Buffer.from(value);
    const result = await sdk.identify(bytes);
    const matches = result?.matches.map(({ name, confidence }) => ({ name, confidence })) ?? [];
    assert.equal(matches[0]?.name, firstMatch);
    assert.ok(matches.length >= minMatches);
    if (typeof value === 'string' && value.includes(salt)) {
      assert.equal(result.matches[0].salt.value, salt);
      assert.ok(result.matches[0].salt.note.includes(salt));
    }
    const expected = {
      schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId, matches,
    };
    writeFileSync(file, bytes);
    for (const run of [spawnCli(identify, bytes), spawnCli(['identify', file, '--json'])]) {
      assert.equal(run.status, 0, run.stderr);
      assert.equal(run.stderr, '');
      assert.doesNotMatch(run.stdout, /PRIVATE_IDENTIFY_SALT|private-identify-file/);
      assert.match(run.stdout, /^[^\n]+\n$/);
      assert.deepEqual(JSON.parse(run.stdout), expected);
    }
  }
});

test('identify preserves ties, duplicates and low scores while projecting only public fields', () => {
  const cwd = copyCli('identify-matches');
  writeFileSync(join(cwd, 'sdk.mjs'), `export const loadSdk = () => ({
    engineVersion: 'test', buildId: 'test', capabilities: () => ({ maxInputLength: 10 }),
    identify: () => ({
      summary: 'private summary', terminal: true, oneWay: true, truncated: true,
      matches: [
        { name: 'First', confidence: 0.8, reason: 'secret', context: 'private',
          salt: { value: 'secret' }, preview: 'secret', decoded: 'secret' },
        { name: 'Second', confidence: 0.8 },
        { name: 'First', confidence: 0.8 },
        { name: 'Third', confidence: 0 },
      ],
    }),
  });`);
  assert.deepEqual(run(identify, '', 0, { bin: join(cwd, 'decodebox.mjs') }), {
    schemaVersion: 1, engineVersion: 'test', buildId: 'test',
    matches: [
      { name: 'First', confidence: 0.8 },
      { name: 'Second', confidence: 0.8 },
      { name: 'First', confidence: 0.8 },
      { name: 'Third', confidence: 0 },
    ],
  });
});

test('auto-decode reports the SDK path and termination for files and stdin', async () => {
  const file = join(temp, 'private-auto-decode-file');
  const secret = 'PRIVATE_AUTO_DECODE_TEXT!';
  const nested = base64(base64(secret));
  const mixed = encodeURIComponent(base64('Hello, world!'));
  for (const [value, reason, ids, depth] of [
    [nested, 'plain', ['from-base64', 'from-base64']],
    [mixed, 'plain', ['url-decode', 'from-base64']],
    [nested, 'depth', ['from-base64'], 1],
    [nested, 'depth', ['from-base64'], 0],
    [Buffer.from('89504e470d0a1a0a', 'hex'), 'identified', []],
    [Buffer.from([0xff, 0x00, 0xfe]), 'tooShort', []],
    ['', 'plain', []],
    [' \t\n', 'plain', []],
  ]) {
    const input = Buffer.from(value);
    const options = depth === undefined ? {} : { maxDepth: depth };
    const flags = depth === undefined ? [] : ['--max-depth', String(depth)];
    let layer = await sdk.autoDecode(input, options);
    const layers = [];
    while (layer.children.length) {
      layer = layer.children[0];
      layers.push({ id: layer.steps.at(-1).opId, confidence: layer.confidence });
    }
    assert.deepEqual(layers.map(({ id }) => id), ids);
    assert.equal(layer.terminus.reason, reason);
    const report = {
      schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId,
      layers, termination: { reason, complete: layer.terminus.complete },
    };
    writeFileSync(file, input);
    for (const result of [
      spawnCli([...autoDecode, ...flags], input),
      spawnCli(['auto-decode', file, '--json', ...flags]),
    ]) {
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stderr, '');
      assert.equal(result.stdout, JSON.stringify(report) + '\n');
    }
  }
});

test('auto-decode validates command-specific limits and handles SDK budget exhaustion', () => {
  const cwd = copyCli('auto-decode-options');
  const bin = join(cwd, 'decodebox.mjs');
  writeFileSync(join(cwd, 'sdk.mjs'), `export const loadSdk = () => ({
    engineVersion: 'test', buildId: 'test', capabilities: () => ({ maxInputLength: 10 }),
    autoDecode(input, { maxDepth, budgetMs }) {
      if (maxDepth !== 64 || budgetMs !== Number(Buffer.from(input).toString())) {
        throw new Error('Invalid options');
      }
      return { depth: 0, children: [], embedded: [{ output: 'private' }],
        alternatives: [{ format: 'private' }], output: 'private',
        terminus: { reason: 'budget', complete: false, note: 'private' } };
    },
  });`);
  for (const [flags, budget] of [[[], '10000'], [['--budget-ms', '0'], '0'],
    [['--max-depth', '64', '--budget-ms', '60000'], '60000']]) {
    assert.deepEqual(run([...autoDecode, ...flags], budget, 0, { bin }), {
      schemaVersion: 1, engineVersion: 'test', buildId: 'test',
      layers: [], termination: { reason: 'budget', complete: false },
    });
  }
  for (const [flag, value] of [
    ['--max-depth', '65'], ['--max-depth', '-1'], ['--max-depth', '1.5'],
    ['--budget-ms', '60001'], ['--budget-ms', '-1'], ['--budget-ms', '1e3'],
    ['--budget-ms', 'private-limit'],
  ]) {
    assert.doesNotMatch(run([...autoDecode, `${flag}=${value}`], '', 2), /private-limit/);
  }
  for (const args of [analyse, detect, identify]) {
    assert.match(run([...args, '--max-depth', '1'], '', 2), /^Usage:/);
    assert.match(run([...args, '--budget-ms', '0'], '', 2), /^Usage:/);
  }
});

test('bake matches the SDK for files and stdin and includes output only on request', async () => {
  const recipeFile = join(temp, 'recipe café.json');
  const inputFile = join(temp, 'bake input');
  const secret = 'PRIVATE_RECIPE_VALUE';
  const steps = [{ opId: 'from-base64' }, { opId: 'reverse', disabled: true },
    { opId: 'find-replace', args: { Find: 'Hello', Replace: secret } },
    { opId: 'reverse' }, { opId: 'reverse' }];
  const args = ['--recipe', recipeFile, '--json'];

  for (const [bytes, recipe, expectedOutput] of [
    [Buffer.from(base64('Hello')), steps, secret],
    [Buffer.from(base64('Hello')), { steps }, secret],
    [Buffer.from('255'), [{ opId: 'to-base', args: [{ name: 'Radix', value: 16 }] }], 'ff'],
    [Buffer.from('AP9B'), [{ opId: 'from-base64' }], '\x00\xffA'],
    [Buffer.from('89504e470d0a1a0a', 'hex'), [], '\x89PNG\r\n\x1a\n'],
    [Buffer.from('{"a":1}'), [], '{"a":1}'],
    [Buffer.alloc(0), [{ opId: 'reverse', disabled: true }], ''],
  ]) {
    writeFileSync(inputFile, bytes);
    // Accept files saved with a UTF-8 BOM.
    writeFileSync(recipeFile, '\ufeff' + JSON.stringify(recipe));
    const { completedOperations, outputType, byteLength, output } = await sdk.bake(bytes, recipe);
    assert.equal(output, expectedOutput);
    if (recipe === steps) assert.deepEqual(completedOperations, ['from-base64', 'find-replace', 'reverse']);
    const expected = { schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId,
      completedOperations, outputType, byteLength };
    for (const source of ['-', inputFile]) {
      const input = source === '-' ? bytes : '';
      assert.deepEqual(run(['bake', source, ...args], input), expected);
      assert.deepEqual(run(['bake', source, ...args, '--include-output'], input), { ...expected, output });
    }
  }
});

test('bake rejects malformed, oversize and invalid recipes with sanitized errors', () => {
  const file = join(temp, 'private recipe.json');
  const args = ['bake', '-', '--json', '--recipe', file];
  const limit = 4 * 1024 * 1024;
  const maxSteps = sdk.capabilities().maxSteps;
  writeFileSync(file, '[]'.padEnd(limit, ' '));
  assert.equal(run(args, '').byteLength, 0);
  writeFileSync(file, '{"steps":[],"metadata":' + '['.repeat(6000) + '0' + ']'.repeat(6000) + '}');
  assert.equal(run(args, '').byteLength, 0);
  writeFileSync(file, JSON.stringify(Array.from({ length: maxSteps }, () => ({
    opId: 'reverse', disabled: true,
  }))));
  assert.deepEqual(run(args, '').completedOperations, []);
  for (const [recipe, message] of [
    ['[]'.padEnd(limit + 1, ' '), 'Recipe exceeds the 4194304 byte limit.'],
    ['{"private":', 'Recipe must be valid UTF-8 JSON.'],
    [Buffer.from([0x5b, 0x22, 0xff, 0x22, 0x5d]), 'Recipe must be valid UTF-8 JSON.'],
    ['', 'Recipe must be valid UTF-8 JSON.'],
    ['null', 'Invalid recipe.'],
    ['{"steps":{}}', 'Invalid recipe.'],
    ['[null]', 'Invalid recipe.'],
    [JSON.stringify(Array.from({ length: maxSteps + 1 }, () => ({ opId: 'reverse' }))), 'Invalid recipe.'],
    ['[{"opId":"private-operation","disabled":true}]', 'Recipe contains an unknown operation.'],
    ['[{"opId":"reverse","disabled":"false"}]', 'Invalid recipe.'],
    ['[{"opId":"reverse","args":{"private-argument":"secret"}}]', 'Invalid recipe.'],
    ['[{"opId":"to-base","args":{"Radix":"16"}}]', 'Invalid recipe.'],
    ['[{"opId":"to-base","args":{"Radix":37}}]', 'Invalid recipe.'],
    ['[{"opId":"to-base","args":[{"name":"Radix","value":2},{"name":"Radix","value":3}]}]', 'Invalid recipe.'],
  ]) {
    writeFileSync(file, recipe);
    assert.equal(run(args, '', 2).trim(), message);
  }
  assert.equal(run(['bake', '-', '--json', '--recipe', join(temp, 'missing-private')], '', 2).trim(),
    'Cannot read recipe file.');
  assert.match(run(['bake', '-', '--json', '--recipe', temp], '', 2), /recipe/i);
  writeFileSync(file, JSON.stringify([
    { opId: 'reverse' }, { opId: 'jump', args: { Label: 'private-label' } },
  ]));
  assert.equal(run([...args, '--include-output'], 'private input', 3).trim(),
    'Recipe failed at step index 1.');
});

test('bake requires a recipe path and reserves output flags for recipe execution', () => {
  for (const args of [
    ['bake', '-', '--json'], ['bake', '-', '--recipe', emptyRecipe], ['bake', '-', '--json', '--recipe=-'],
    ['bake', '-', '--json', '--recipe='], [...bake, '--max-depth', '1'], [...bake, '--budget-ms', '0'],
    ...[analyse, detect, identify, autoDecode].flatMap(args =>
      [[...args, '--recipe', emptyRecipe], [...args, '--include-output']]),
  ]) {
    assert.match(run(args, '', 2), /^Usage:/);
  }
});

test('bake rejects a recipe pipe without waiting for a writer', { skip: process.platform === 'win32' }, () => {
  const pipe = join(temp, 'recipe pipe');
  execFileSync('mkfifo', [pipe]);
  assert.equal(run(['bake', '-', '--json', '--recipe', pipe], '', 2).trim(),
    'Recipe must be a regular file.');
});

test('bake rejects malformed recipes before waiting for stdin', async () => {
  const file = join(temp, 'malformed recipe.json');
  for (const [recipe, message] of [
    ['{', 'Recipe must be valid UTF-8 JSON.'],
    ['{"steps":{}}', 'Invalid recipe.'],
  ]) {
    writeFileSync(file, recipe);
    const child = spawn(process.execPath, [cli, 'bake', '-', '--recipe', file, '--json'], { timeout: 5000 });
    const stdout = text(child.stdout);
    const stderr = text(child.stderr);
    // Leave stdin open so validation must finish before the input stream ends.
    const [status] = await once(child, 'close');
    assert.equal(status, 2);
    assert.equal(await stdout, '');
    assert.equal((await stderr).trim(), message);
  }
});

test('rejects malformed commands and unreadable input without exposing arguments', () => {
  const dir = join(temp, 'private-dir');
  mkdirSync(dir);
  for (const args of [[], ['analyse', '-'], ['decode', '-', '--json'], [...analyse, 'extra'],
    ['detect', '-'], ['detect', '--json'], [...detect, '--timeout', '0'], [...detect, 'extra'],
    ['identify', '-'], ['identify', '--json'], [...identify, '--timeout', '0'], [...identify, 'extra'],
    ['auto-decode', '-'], ['auto-decode', '--json'], [...autoDecode, '--max-depth'],
    [...analyse, '--unknown'], [...analyse, '--timeout'], [...analyse, '--timeout', '0'],
    [...analyse, '--timeout', '1.5'], [...analyse, '--timeout', '100000'],
    ['analyse', dir, '--json']]) {
    assert.doesNotMatch(run(args, '', 2), /private-|Error:|\n {4}at /);
  }
  assert.match(run(['analyse', 'missing/private-file', '--json'], '', 2),
    /^Cannot read input \(ENOENT\)\.\s*$/);
  assert.match(run(['identify', 'missing/private-file', '--json'], '', 2),
    /^Cannot read input \(ENOENT\)\.\s*$/);
  assert.match(run(['auto-decode', 'missing/private-file', '--json'], '', 2),
    /^Cannot read input \(ENOENT\)\.\s*$/);
  assert.match(run(['bake', 'missing/private-file', '--json', '--recipe', emptyRecipe], '', 2),
    /^Cannot read input \(ENOENT\)\.\s*$/);
});

test('prints help and version on stdout', () => {
  const help = spawnCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: decodebox analyse/);
  assert.match(help.stdout, /decodebox detect/);
  assert.match(help.stdout, /decodebox identify/);
  assert.match(help.stdout, /decodebox auto-decode/);
  assert.match(help.stdout, /decodebox bake/);
  assert.match(help.stdout, /decodebox batch/);
  assert.ok(help.stdout.includes(`${detectionLimit / 1024} KiB`));
  assert.equal(help.stderr, '');
  const version = spawnCli(['--version']);
  assert.equal(version.status, 0);
  assert.equal(version.stdout,
    `decodebox-cli ${pkg.version} (SDK ${pin.engineVersion}, build ${sdk.buildId})\n`);
});

test('the byte limit applies to files and stdin and includes the exact boundary', () => {
  const limit = sdk.capabilities().maxInputLength;
  const result = spawnCli(analyse, Buffer.alloc(limit));
  assert.equal(result.stderr, '');
  const { truncated } = JSON.parse(result.stdout);
  assert.equal(typeof truncated, 'boolean');
  assert.equal(result.status, truncated ? 4 : 0);

  // Whitespace can exceed the measurement limit even when the SDK returns early.
  const exact = Buffer.alloc(limit, ' ');
  assert.equal(run(detect, exact).sampling.inputExceedsLimit, true);
  const full = run(autoDecode, exact);
  assert.deepEqual(full.layers, []);
  assert.deepEqual(full.termination, { reason: 'plain', complete: true });
  const file = join(temp, 'input-limit');
  writeFileSync(file, exact);
  assert.deepEqual(run(['auto-decode', file, '--json']), full);
  assert.equal(run(bake, exact).byteLength, limit);
  assert.equal(run(['bake', file, '--recipe', emptyRecipe, '--json']).byteLength, limit);

  const oversized = Buffer.alloc(limit + 1);
  assert.match(run(analyse, oversized, 2), /limit/i);
  writeFileSync(file, oversized);
  assert.match(run(['analyse', file, '--json'], '', 2), /limit/i);
  assert.match(run(detect, oversized, 2), /limit/i);
  assert.match(run(['detect', file, '--json'], '', 2), /limit/i);
  assert.match(run(identify, oversized, 2), /limit/i);
  assert.match(run(['identify', file, '--json'], '', 2), /limit/i);
  assert.match(run(autoDecode, oversized, 2), /limit/i);
  assert.match(run(['auto-decode', file, '--json'], '', 2), /limit/i);
  assert.match(run(bake, oversized, 2), /limit/i);
  assert.match(run(['bake', file, '--recipe', emptyRecipe, '--json'], '', 2), /limit/i);
});

test('identify passes the full input at the byte limit for both input sources', () => {
  const limit = 4 * 1024 * 1024;
  const uuid = '550e8400-e29b-41d4-a716-446655440000';
  const input = Buffer.alloc(limit, ' ');
  input.write(uuid, limit - uuid.length);
  const file = join(temp, 'identify-at-limit');
  writeFileSync(file, input);
  const piped = run(identify, input);
  assert.deepEqual(piped.matches, [{ name: 'UUID', confidence: 0.97 }]);
  assert.deepEqual(run(['identify', file, '--json']), piped);
});

for (const args of [analyse, detect, identify, autoDecode, bake]) {
  test(`${args[0]} reports a closed output pipe without a stack trace`, async () => {
    const child = spawn(process.execPath, [cli, ...args], { timeout: 10_000 });
    const diagnostic = text(child.stderr);
    child.stdout.destroy();
    child.stdin.end('https://example.org');
    const [status] = await once(child, 'close');
    assert.equal(status, 3);
    assert.match(await diagnostic, /^Cannot write report\.\s*$/);
  });
}

test('makes no network requests', () => {
  const offline = 'data:text/javascript,' + encodeURIComponent(
    "import net from 'node:net';" +
    "globalThis.fetch = () => { throw Error('network'); };" +
    "net.Socket.prototype.connect = () => { throw Error('network'); };",
  );
  const input = base64('Visit https://example.org');
  for (const args of [analyse, detect, identify, autoDecode, bake]) {
    assert.deepEqual(run(args, input, 0, { node: ['--import', offline] }), run(args, input));
  }
});

test('explains a missing SDK build', () => {
  const bin = join(copyCli('unbuilt'), 'decodebox.mjs');
  for (const args of [analyse, detect, identify, autoDecode, bake]) {
    assert.match(run(args, '', 3, { bin }), /^DecodeBox SDK is missing\. Run npm run build/);
  }
});

test('requires a valid SDK limit and enforces the smaller of the SDK and CLI limits', () => {
  const cwd = copyCli('limits');
  const bin = join(cwd, 'decodebox.mjs');
  function setLimit(bytes) {
    writeFileSync(join(cwd, 'sdk.mjs'), `export const loadSdk = () => ({
      capabilities: () => ({ maxInputLength: ${bytes} }),
    });`);
  }
  setLimit(undefined);
  for (const name of ['analyse', 'detect', 'identify', 'auto-decode']) {
    assert.match(run([name, 'missing-file', '--json'], '', 3, { bin }), /Invalid SDK input limit/);
  }
  setLimit(3);
  assert.match(run(detect, 'abcd', 2, { bin }), /3 byte limit/);
  assert.match(run(identify, 'abcd', 2, { bin }), /3 byte limit/);
  assert.match(run(autoDecode, 'abcd', 2, { bin }), /3 byte limit/);
  assert.match(run(bake, 'abcd', 2, { bin }), /3 byte limit/);
  setLimit(8 * 1024 * 1024);
  assert.match(run(detect, Buffer.alloc(4194305), 2, { bin }), /4194304 byte limit/);
});

test('reports SDK failures, crashes and hangs as exit 3 without leaking details', () => {
  const cwd = copyCli('fake');
  const bin = join(cwd, 'decodebox.mjs');
  const crash = "setImmediate(() => { throw Error('secret'); });";
  function check(load, body, message, args = analyse, engineVersion = 'test', status = 3) {
    const method = { 'auto-decode': 'autoDecode', batch: 'analyse' }[args[0]] ?? args[0];
    writeFileSync(join(cwd, 'sdk.mjs'), `export async function loadSdk() {
      ${load}
      return { engineVersion: ${JSON.stringify(engineVersion)}, buildId: 'test', capabilities: () => ({ maxInputLength: 10 }),
        ${method}() { ${body} } };
    }`);
    assert.equal(run(args, 'input', status, { bin }).trim(), message);
  }
  const dir = batchDir();
  writeFileSync(join(dir, 'sample'), 'abc');
  check('', 'for (;;) {}', 'Batch analysis timed out after 1 s.', [...batch(dir), '--timeout', '1']);
  check('', "throw Error('secret');", 'Batch analysis failed.', batch(dir));
  check("throw Error('secret');", '', 'DecodeBox SDK could not be loaded.');
  check('', 'for (;;) {}', 'Analysis timed out after 1 s.', [...analyse, '--timeout', '1']);
  check('', 'for (;;) {}', 'Detection timed out after 1 s.', [...detect, '--timeout', '1']);
  check('', "throw Object.assign(Error('secret'), { code: 'private-data' });", 'Detection failed.', detect);
  check('', "throw Object.assign(Error('secret'), { name: 'AbortError' });", 'Detection failed.', detect);
  check('', "return [{ id: 'test', confidence: NaN }];", 'Detection failed.', detect);
  check('', "return [{ id: { secret: true }, confidence: 1 }];", 'Detection failed.', detect);
  check('', 'process.exit();', 'Detection failed (WORKER_EXIT).', detect);
  check('', 'for (;;) {}', 'Identification timed out after 1 s.', [...identify, '--timeout', '1']);
  check('', 'process.exit();', 'Identification failed (WORKER_EXIT).', identify);
  for (const body of [
    "throw Object.assign(Error('secret'), { code: 'private-data' });",
    "throw Object.assign(Error('secret'), { name: 'AbortError' });",
    'return undefined;',
    'return { matches: [] };',
    'return { matches: Array(1) };',
    'return { matches: [null] };',
    "return { matches: [{ name: ' ', confidence: 1 }] };",
    "return { matches: [{ name: { secret: true }, confidence: 1 }] };",
    ...['NaN', 'Infinity', '-0.1', '1.1', "'0.5'"].map(confidence =>
      `return { matches: [{ name: 'Label', confidence: ${confidence} }] };`),
  ]) {
    check('', body, 'Identification failed.', identify);
  }
  check('', 'return null;', 'Identification failed.', identify, null);
  check('', 'for (;;) {}', 'Automatic decoding timed out after 1 s.', [...autoDecode, '--timeout', '1']);
  check('', 'process.exit();', 'Automatic decoding failed (WORKER_EXIT).', autoDecode);
  for (const body of [
    "throw Object.assign(Error('secret'), { code: 'private-data' });",
    'return null;',
    'return { depth: 0, children: [null, null] };',
    'return { depth: 0, children: [] };',
    "return { depth: 0, children: [], terminus: { reason: 'private-data', complete: false } };",
    "return { depth: 0, children: [{ depth: 1, children: [], steps: [{ opId: 'test' }], confidence: NaN }] };",
    'const root = { depth: 0, children: [] }; root.children.push(root); return root;',
  ]) {
    check('', body, 'Automatic decoding failed.', autoDecode);
  }
  check('', 'for (;;) {}', 'Recipe execution timed out after 1 s.', [...bake, '--timeout', '1']);
  check('', 'process.exit();', 'Recipe execution failed (WORKER_EXIT).', bake);
  check('', "throw Object.assign(Error('secret'), { code: 'LIMIT_EXCEEDED' });",
    'Recipe exceeds an SDK limit.', bake, 'test', 2);
  for (const body of [
    "throw Object.assign(Error('secret'), { code: 'private-data' });",
    'return null;',
    "return { output: '', outputType: 'private-data', byteLength: 0, completedOperations: [] };",
    "return { output: '', outputType: 'text', byteLength: -1, completedOperations: [] };",
    "return { output: '', outputType: 'text', byteLength: 0, completedOperations: Array(1) };",
    "return { error: { stepIndex: 3, message: 'secret' } };",
  ]) {
    check('', body, 'Recipe execution failed.', bake);
  }
  check('', 'process.exit();', 'Analysis failed (WORKER_EXIT).');
  check('', 'return new Promise(() => {});', 'Analysis failed (WORKER_EXIT).');
  check('', `${crash} return new Promise(() => {});`, 'Analysis failed.');
  check('', "throw Object.assign(Error('secret'), { code: 'BROKEN' });",
    'Analysis failed (BROKEN).');
  assert.match(run(analyse, 'input', 3, { bin, debug: '1' }), /secret[^]*\n {4}at /);
});

test('a worker crash while waiting for stdin is an analysis failure', async () => {
  const cwd = copyCli('crash');
  writeFileSync(join(cwd, 'sdk.mjs'), `export const loadSdk = async () => ({
    capabilities() {
      setTimeout(() => { throw Error('secret'); }, 50);
      return { maxInputLength: 10 };
    },
  });`);
  const child = spawn(process.execPath, [join(cwd, 'decodebox.mjs'), ...analyse], {
    timeout: 20_000, env: { ...process.env, DECODEBOX_DEBUG: '' },
  });
  const diagnostic = text(child.stderr);
  // Keep stdin open. The worker failure must end the command on its own.
  const [status] = await once(child, 'close');
  assert.equal(status, 3);
  assert.match(await diagnostic, /^Analysis failed\.\s*$/);
});
