const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const YAML = require('yaml'); // From the pinned Release Please toolchain.

const workflow = YAML.parse(fs.readFileSync('.github/workflows/release-please.yml', 'utf8')).jobs;
const archiveJob = YAML.parse(fs.readFileSync('.github/workflows/sdk-archive.yml', 'utf8')).jobs.archive;
const cliUpdate = YAML.parse(fs.readFileSync('.github/workflows/cli-sdk-update.yml', 'utf8'));
const { verifyArchiveRelease } = require('./verify-archive-release.cjs');
const action = YAML.parse(fs.readFileSync('.github/actions/standalone-release/action.yml', 'utf8')).runs.steps;
const upload = action.find(step => step.id === 'standalone');
const tag = 'v0.1.2';
const name = 'OWASP-DecodeBox-Standalone-' + tag + '.html';
const title = 'v0.1.2';
const notes = '## [0.1.2](https://github.com/OWASP/DecodeBox/compare/v0.1.1...v0.1.2) (2026-11-22)\n\n### Fixed\n\n- Restore a preference.';

function fixture(t, releaseTag = tag) {
  // PATH will contain this one directory. Ignore caller-controlled TMPDIR (it can contain ':').
  const dir = fs.mkdtempSync('/tmp/decodebox-release-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const gh = path.join(bin, 'gh');
  fs.symlinkSync(process.execPath, path.join(bin, 'node'));
  // The workflow runs on Ubuntu. Expose only the utilities its tested steps need.
  for (const tool of ['python3', 'jq', 'cp', 'cut', 'sha256sum', 'grep', 'cmp']) {
    fs.symlinkSync('/usr/bin/' + tool, path.join(bin, tool));
  }
  fs.copyFileSync(path.join(__dirname, 'fixtures/fake-gh.py'), gh);
  fs.chmodSync(gh, 0o755);
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.writeFileSync(path.join(dir, 'dist/decodebox.html'), '<html>offline</html>');
  const version = releaseTag.slice(1);
  const originalNotes = notes.replaceAll('0.1.2', version);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version }));
  const file = path.join(dir, 'state.json');
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const write = state => fs.writeFileSync(file, JSON.stringify(state));
  write({ calls: [], release: { tag_name: releaseTag, id: 901, name: releaseTag, body: originalNotes, draft: false,
    published_at: '2026-11-22T00:00:00Z', assets: [] } });
  const config = path.join(dir, 'gh-config');
  fs.mkdirSync(config, { mode: 0o700 });
  const env = { PATH: bin, HOME: dir, GH_CONFIG_DIR: config, FAKE_GH_STATE: file, RUNNER_TEMP: dir,
    GITHUB_OUTPUT: path.join(dir, 'output'), GITHUB_REPOSITORY: 'OWASP/DecodeBox',
    REPLACE_STANDALONE: 'false', RELEASE_TAG: releaseTag, RELEASE_ID: '901', RELEASE_VERSION: version,
    ORIGINAL_TITLE: releaseTag, ORIGINAL_NOTES: originalNotes };
  function check(r, success) {
    assert.ifError(r.error);
    assert.equal(r.status, success ? 0 : 1, r.stderr || r.stdout);
    return r.stderr;
  }
  const cli = (mode, success = true, overrides = {}) => check(
    spawnSync(process.execPath, ['publish-release-notes.cjs', mode], {
      cwd: __dirname, env: { ...env, ...overrides }, shell: false, encoding: 'utf8',
    }), success);
  // Execute the checked-in workflow step on stdin. Its environment is data, never shell source.
  const runShell = step => spawnSync('/bin/bash', ['-eu', '-o', 'pipefail', '-s'], {
      input: step.run, cwd: dir, env, shell: false, encoding: 'utf8',
    });
  const shell = (step, success = true) => check(runShell(step), success);
  function standalone(success = true) {
    shell(action[0]);
    shell(upload, success);
    if (success) {
      const receipt = fs.readFileSync(env.GITHUB_OUTPUT, 'utf8').trim();
      assert.match(receipt, /^digest=sha256:[a-f0-9]{64}$/);
      env.VERIFIED_DIGEST = receipt.slice('digest='.length);
    } else assert(!fs.existsSync(env.GITHUB_OUTPUT));
  }
  const change = fn => { const state = read(); fn(state); write(state); };
  const fault = value => change(state => { state.fault = value; });
  const patchCount = () => read().calls.filter(([args]) => args[2] === 'PATCH').length;
  return { cli, shell, runShell, standalone, read, change, fault, patchCount, env, dir };
}

test('publisher and workflow children use only the offline CLI and fixture configuration', t => {
  // Use dummy caller values. The fake CLI checks its actual environment on every call.
  const caller = fs.mkdtempSync(path.join(os.tmpdir(), 'decodebox-caller-'));
  t.after(() => fs.rmSync(caller, { recursive: true, force: true }));
  fs.symlinkSync('/bin/false', path.join(caller, 'gh'));
  const sentinels = {
    PATH: caller, HOME: caller, GH_CONFIG_DIR: caller, XDG_CONFIG_HOME: caller,
    TMPDIR: caller + ':ignored',
    GH_TOKEN: 'caller-only', GITHUB_TOKEN: 'caller-only', GH_ENTERPRISE_TOKEN: 'caller-only',
    GITHUB_ENTERPRISE_TOKEN: 'caller-only', GH_HOST: 'caller.invalid',
    GIT_CONFIG_GLOBAL: caller, GH_TEST_CALLER_ONLY: 'caller-only',
  };
  for (const [key, value] of Object.entries(sentinels)) {
    const original = process.env[key];
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
    process.env[key] = value;
  }
  const f = fixture(t);
  f.cli('baseline');
  f.shell(action[0]);
  assert.equal(f.patchCount(), 1);
  // Ask Bash to resolve gh without executing it. Losing the shim must fail closed
  // even on a runner with its own authenticated GitHub CLI installed.
  fs.renameSync(path.join(f.dir, 'bin', 'gh'), path.join(f.dir, 'disabled-gh'));
  f.shell({ run: 'if command -v gh; then exit 1; fi' });
  assert.match(f.cli('baseline', false), /spawnSync gh ENOENT/);
  assert.equal(f.read().calls.at(-1)[0][1], 'repos/OWASP/DecodeBox/releases/tags/' + tag);
});

test('normal release records an idempotent baseline, verifies the build digest, then formats once', t => {
  const f = fixture(t);
  f.cli('baseline');
  assert(f.read().release.body.startsWith(notes + '\n\n<!-- decodebox-release-notes:v2 baseline '));
  const hashes = [notes, title].map(text => createHash('sha256').update(text).digest('hex'));
  assert(f.read().release.body.includes('v2 baseline ' + hashes.join(' ') + ' '));
  assert.equal(f.read().release.name, title);
  f.cli('baseline');
  assert.equal(f.patchCount(), 1);
  f.cli('format', false); // No asset yet.
  f.standalone();
  f.cli('format', false, { VERIFIED_DIGEST: 'sha256:' + '0'.repeat(64) });
  assert.equal(f.patchCount(), 1);
  f.cli('format');
  const release = f.read().release;
  assert.equal(release.name, 'OWASP DecodeBox ' + tag);
  assert.equal(release.body.split('## Standalone Edition').length, 2);
  assert(release.body.includes('by [@alice](https://github.com/alice)'));
  assert.equal(release.body.split('[@alice](https://github.com/alice) made their first contribution').length, 2);
  assert.match(release.body, /<!-- decodebox-release-notes:v2 formatted /);
  const archive = release.body.match(/ ([A-Za-z0-9+/]+=*) [a-f0-9]{64} -->$/)[1];
  assert.deepEqual(JSON.parse(Buffer.from(archive, 'base64')), [title, notes]);
  f.cli('repair');
  assert.deepEqual(f.read().release, release);
  assert.equal(f.patchCount(), 2);
});

test('only the creation response can establish a missing baseline after an interrupted write', t => {
  const f = fixture(t);
  f.fault('reject PATCH');
  f.cli('baseline', false);
  assert.equal(f.read().release.body, notes);
  f.standalone();
  f.fault();
  f.cli('repair', false); // Recovery cannot bless an unmarked body, even with a valid asset.
  f.fault('lose PATCH response');
  f.cli('baseline', false);
  f.fault();
  f.cli('baseline');
  assert.equal(f.patchCount(), 2);
  f.cli('repair');
  assert.equal(f.patchCount(), 3);
  f.fault('concurrent edit');
  f.cli('repair', false); // The no-op check also observes edits during asset verification.
  assert.equal(f.patchCount(), 3);
});

for (const fault of ['upload', 'digest']) {
  test(fault + ' failure preserves the original baseline and emits no verified digest', t => {
    const f = fixture(t);
    f.cli('baseline');
    const initial = f.read().release.body;
    f.fault(fault);
    f.standalone(false);
    f.cli('repair', false);
    assert.equal(f.read().release.body, initial);
    assert.equal(f.patchCount(), 1);
    f.fault();
    f.env.REPLACE_STANDALONE = 'true'; // Explicit maintenance rebuild can replace mismatched bytes.
    f.standalone();
    f.cli('repair');
    assert.equal(f.patchCount(), 2);
  });
}

for (const fault of ['reject PATCH', 'lose PATCH response', 'invalid PATCH reply']) {
  test('recover after ' + fault + ' and repeat without a second applied update', t => {
    const f = fixture(t);
    f.cli('baseline');
    f.standalone();
    f.fault(fault);
    f.cli('format', false);
    f.fault();
    const before = f.patchCount();
    f.cli('repair');
    const saved = f.read().release;
    f.cli('repair');
    assert.equal(f.patchCount(), before + Number(fault === 'reject PATCH'));
    assert.deepEqual(f.read().release, saved);
    assert.equal(saved.body.split("## What's Changed").length, 2);
  });
}

test('unmarked, tampered, partial and manually edited releases fail closed', t => {
  const f = fixture(t);
  f.standalone();
  f.cli('repair', false);
  f.cli('baseline', false, { ORIGINAL_TITLE: 'Different creation title' });
  assert.equal(f.patchCount(), 0);
  f.cli('baseline');
  const baseline = f.read().release;
  const wrongSeal = body => body.replace(/[a-f0-9]{64} -->$/, '0'.repeat(64) + ' -->');
  for (const body of [baseline.body + ' ', baseline.body.replace('preference.', 'preference!'),
    wrongSeal(baseline.body), baseline.body.slice(0, -3), baseline.body + baseline.body, notes]) {
    f.change(s => { s.release.body = body; });
    f.cli('repair', false);
    assert.equal(f.read().release.body, body);
  }
  f.change(s => { s.release = { ...baseline, name: 'Maintainer title' }; });
  f.cli('repair', false);
  f.change(s => { s.release = baseline; });
  f.fault('concurrent edit');
  f.cli('repair', false);
  assert.equal(f.read().release.name, 'Edited during contributor lookup');
  assert.equal(f.patchCount(), 1);
  f.fault('contributors');
  f.change(s => { s.release.name = 'OWASP DecodeBox ' + tag; });
  f.cli('repair');
  const formatted = f.read().release;
  const [, payload] = f.read().calls.at(-1);
  assert.deepEqual(Object.keys(payload), ['body']); // Expected title already present.
  assert(!formatted.body.includes('## New Contributors'));
  f.change(s => { s.release.name = title; });
  f.cli('repair', false);
  f.change(s => { s.release = { ...formatted, body: wrongSeal(formatted.body) }; });
  f.cli('repair', false);
  assert.equal(f.patchCount(), 2);
});

test('repair validates the release identity and the uploaded bytes before touching metadata', t => {
  const f = fixture(t);
  for (const value of ['v0.1.0', 'v0.1.1', 'v01.1.2', '0.1.2', 'v1.2.3-rc.1', '../main', '']) {
    f.cli('repair', false, { RELEASE_TAG: value });
  }
  assert.equal(f.read().calls.length, 0);
  f.cli('baseline');
  f.standalone();
  const release = f.read().release;
  for (const bad of [{ draft: true }, { published_at: null }, { tag_name: 'v0.3.5' }, { id: 0 },
    { assets: [] }, { assets: [{ ...release.assets[0], state: 'open' }] },
    { assets: [{ ...release.assets[0], name: 'wrong.html' }] }, { assets: [{ ...release.assets[0], digest: null }] }]) {
    f.change(s => { s.release = { ...release, ...bad }; });
    f.cli('repair', false);
  }
  f.change(s => { s.release = release; });
  fs.appendFileSync(path.join(f.dir, name), 'modified');
  f.cli('repair', false);
  f.fault('invalid JSON');
  f.cli('repair', false);
  assert.equal(f.patchCount(), 1);
});

test('baseline rechecks the creation response before PATCH', t => {
  const f = fixture(t);
  f.fault('baseline edit');
  f.cli('baseline', false);
  assert.equal(f.patchCount(), 0);
  assert.equal(f.read().release.body, 'Maintainer edit before baseline.');
});

test('an interrupted PR lookup leaves the baseline available for a retry', t => {
  const f = fixture(t);
  f.cli('baseline');
  f.standalone();
  const baseline = f.read().release.body;
  f.fault('PR lookup');
  f.cli('format', false);
  assert.equal(f.read().release.body, baseline);
  assert.equal(f.patchCount(), 1);
  f.fault();
  f.cli('repair');
  assert(f.read().release.body.includes('by [@alice](https://github.com/alice)'));
});

test('invalid repository and protected tags make no CLI calls', t => {
  const f = fixture(t);
  for (const repo of ['', 'OWASP/..', 'a/b/c', 'OWASP/DecodeBox?other'])
    f.cli('baseline', false, { GITHUB_REPOSITORY: repo });
  for (const value of ['v0.1.0', 'v0.1.1', 'main']) {
    f.env.RELEASE_TAG = value;
    f.shell(action[0], false);
  }
  assert.deepEqual(f.read().calls, []);
});

test('the release uploads only HTML and still verifies local and legacy SDK manifests', t => {
  const f = fixture(t);
  const step = action.find(s => s.id === 'manifest');
  const node = action.find(s => s.uses?.startsWith('actions/setup-node@'));
  assert.equal(node.with['node-version'], "$" + "{{ hashFiles('released-source/scripts/build-sdk.mjs') != '' && '24.18.0' || '22.23.5' }}");
  assert.match(action.find(s => s.id === 'build').run, /npm run check:sdk-dist/);
  const directory = path.join(f.dir, 'dist/sdk/v1/0.1.2');
  fs.mkdirSync(directory, { recursive: true });
  const manifest = 'checksums\n';
  f.shell(step, false); // Missing local manifest.
  fs.writeFileSync(path.join(directory, 'SHA256SUMS'), manifest);
  f.standalone();
  f.shell(step); // Future releases have no checksum asset.
  assert.deepEqual(f.read().calls.filter(([args]) => args[0] === 'release' && args[1] === 'upload'),
    [[['release', 'upload', tag, path.join(f.dir, name)], null]]);
  f.change(s => { s.manifest = manifest; });
  f.shell(step); // Older releases can already have the matching asset.
  f.change(s => { s.manifest = 'different bytes'; });
  f.shell(step, false);
  assert.equal(f.read().manifest, 'different bytes');
  fs.rmSync(directory, { recursive: true });
  const staging = path.join(f.dir, 'build/sdk');
  fs.mkdirSync(staging, { recursive: true });
  fs.writeFileSync(path.join(staging, 'SHA256SUMS'), manifest);
  f.shell(step, false);
  f.change(s => { s.manifest = manifest; });
  f.shell(step);
});

test('workflow routes are exclusive and formatting requires the baseline and verified upload', t => {
  const f = fixture(t);
  const normal = workflow['release-please'], manual = workflow.maintenance;
  assert.equal(normal.if, "github.ref == 'refs/heads/main' && inputs.release_tag == '' && inputs.repair_release_notes_tag == '' && inputs.archive_tag == ''");
  assert.equal(manual.if, "github.ref == 'refs/heads/main' && (inputs.release_tag != '' || inputs.repair_release_notes_tag != '')");
  assert.deepEqual(manual.permissions, { contents: 'write', 'pull-requests': 'read' });
  const [conflict, checkout, rebuild, verify, repair] = manual.steps;
  assert.equal(manual.steps.length, 5);
  assert.equal(conflict.if, "inputs.archive_tag != '' || (inputs.release_tag != '' && inputs.repair_release_notes_tag != '')");
  f.shell(conflict, false);
  assert(checkout.uses.startsWith('actions/checkout@'));
  assert.equal(rebuild.if, "inputs.release_tag != '' && inputs.repair_release_notes_tag == ''");
  assert.equal(rebuild.uses, './.github/actions/standalone-release');
  assert.equal(repair.if, "inputs.repair_release_notes_tag != '' && inputs.release_tag == ''");
  assert.equal(rebuild.with['replace-standalone'], 'true');
  assert.equal(verify.if, repair.if);
  assert.equal(verify.uses, rebuild.uses);
  assert.equal(verify.with['verify-only'], 'true');
  assert.equal(repair.run, 'node .github/scripts/publish-release-notes.cjs repair');
  const tail = normal.steps.slice(normal.steps.findIndex(step => step.id === 'release'));
  assert.deepEqual(tail.map(s => s.id || s.run), ['release', 'baseline', 'standalone',
    'node .github/scripts/publish-release-notes.cjs format', 'milestone']);
  assert.equal(tail[1].if, "steps.release.outputs.release_created == 'true'");
  assert.equal(tail[2].if, "success() && steps.baseline.outcome == 'success'");
  assert.equal(tail[3].if, "success() && steps.release.outputs.release_created == 'true' && steps.baseline.outcome == 'success' && steps.standalone.outcome == 'success'");
  assert.equal(tail[4].if, "steps.release.outputs.release_created == 'true'");
  const archive = workflow['sdk-archive'];
  assert.equal(archive.needs, 'release-please');
  assert.equal(archive.if, "needs.release-please.outputs.milestone != ''");
  assert.equal(archiveJob.steps.find(s => s.with?.path === 'tagged').with.ref, 'refs/tags/$' + '{{ inputs.tag }}');
  fs.mkdirSync(path.join(f.dir, 'scripts'));
  fs.copyFileSync(path.resolve(__dirname, '../../scripts/sdk-paths.mjs'), path.join(f.dir, 'scripts/sdk-paths.mjs'));
  for (const [version, output] of [['v0.3.4', ''], ['v0.4.0-rc.1', ''], ['v0.4.0', 'tag=v0.4.0\n'],
    ['v0.4.1', ''], ['v0.5.0', 'tag=v0.5.0\n']]) {
    fs.writeFileSync(f.env.GITHUB_OUTPUT, '');
    f.env.RELEASE_TAG = version;
    f.shell(tail[4]);
    assert.equal(fs.readFileSync(f.env.GITHUB_OUTPUT, 'utf8'), output);
  }
  fs.unlinkSync(f.env.GITHUB_OUTPUT);
  f.env.RELEASE_TAG = tag;
  assert.equal(upload.if, "success() && inputs.verify-only != 'true' && steps.build.outcome == 'success'");
  assert.equal(tail[3].env.VERIFIED_DIGEST, '$' + '{{ steps.standalone.outputs.digest }}');
  f.standalone();
  assert.equal(f.patchCount(), 0);
  assert.equal(f.read().release.body, notes);
  assert.equal(f.read().release.name, title);
});

test('release housekeeping and archive publication consume the verified release independently', async t => {
  const producer = workflow['release-please'];
  const housekeeping = workflow['release-pr'];
  const archive = workflow['sdk-archive'];
  const select = producer.steps.find(step => step.id === 'milestone');
  assert.equal(producer.outputs.milestone, '$' + '{{ steps.milestone.outputs.tag }}');
  assert.equal(housekeeping.needs, 'release-please');
  assert.equal(housekeeping.if, undefined);
  assert.deepEqual(housekeeping.permissions, producer.permissions);
  const [checkout, tools, update] = housekeeping.steps;
  assert.equal(checkout.with['persist-credentials'], false);
  assert.equal(tools.uses, './.github/actions/release-please-tools');
  assert.equal(update.env.NODE_PATH, '$' + '{{ runner.temp }}/release-please/node_modules');
  assert.equal(update.run, 'node .github/scripts/release-notes.cjs');

  for (const scenario of ['milestone', 'build failure', 'verification failure', 'pending PR']) {
    await t.test(scenario, t => {
      const f = fixture(t, 'v0.4.0');
      const succeeded = {};
      let output = '';
      if (scenario !== 'pending PR') {
        f.cli('baseline');
        f.shell(action[0]);
        // Run the real standalone build step with an offline build and fixed commit time.
        fs.unlinkSync(path.join(f.dir, 'dist/decodebox.html'));
        const bin = path.join(f.dir, 'bin');
        fs.symlinkSync('/usr/bin/cat', path.join(bin, 'cat'));
        fs.writeFileSync(path.join(bin, 'git'), '#!/bin/sh\necho 1700000000\n', { mode: 0o755 });
        fs.writeFileSync(path.join(bin, 'npm'), [
          '#!/bin/sh', 'case "$*" in', 'clean-install) exit 0 ;;',
          '  "run build") [ "$FAIL_BUILD" = no ] && echo standalone > dist/decodebox.html ;;',
          '  *) exit 2 ;;', 'esac', '',
        ].join('\n'), { mode: 0o755 });
        f.env.FAIL_BUILD = scenario === 'build failure' ? 'yes' : 'no';
        if (scenario === 'verification failure') f.fault('digest');
        const built = f.runShell(action.find(s => s.id === 'build'));
        assert.equal(built.status, scenario === 'build failure' ? 1 : 0, built.stderr);
        const verified = built.status === 0 && f.runShell(upload);
        if (verified) assert.equal(verified.status, scenario === 'verification failure' ? 1 : 0, verified.stderr);
        succeeded['release-please'] = verified && verified.status === 0;
        if (succeeded['release-please']) {
          f.env.VERIFIED_DIGEST = fs.readFileSync(f.env.GITHUB_OUTPUT, 'utf8').trim().slice('digest='.length);
          f.cli('format');
          fs.writeFileSync(f.env.GITHUB_OUTPUT, '');
          fs.mkdirSync(path.join(f.dir, 'scripts'));
          fs.copyFileSync(path.resolve('scripts/sdk-paths.mjs'), path.join(f.dir, 'scripts/sdk-paths.mjs'));
          f.shell(select);
          output = fs.readFileSync(f.env.GITHUB_OUTPUT, 'utf8');
          assert.equal(output, 'tag=v0.4.0\n');
        }
      } else {
        // Release Please succeeded without release_created. All release-only steps skip.
        succeeded['release-please'] = true;
      }

      // Actions applies success() to each job's declared needs. Inject a failing PR writer
      // into the actual housekeeping command, without giving the fixture a network credential.
      const dependenciesPassed = job => [job.needs].flat().every(id => succeeded[id] === true);
      if (dependenciesPassed(housekeeping)) {
        const scripts = path.join(f.dir, '.github/scripts');
        fs.mkdirSync(scripts, { recursive: true });
        fs.writeFileSync(path.join(scripts, 'release-notes.cjs'), 'process.exitCode = 1;');
        const result = f.runShell(update);
        assert.equal(result.status, 1, result.stderr);
        succeeded['release-pr'] = result.status === 0;
      }
      assert.equal(dependenciesPassed(archive) && output !== '', scenario === 'milestone');
    });
  }
});

test('manual recovery only invokes the shared archive workflow for one input on main', () => {
  const recover = workflow['recover-archive'];
  assert.equal(recover.uses, workflow['sdk-archive'].uses);
  assert.equal(recover.if, "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && " +
    "inputs.archive_tag != '' && inputs.release_tag == '' && inputs.repair_release_notes_tag == ''");
  assert.equal(recover.with.tag, '$' + '{{ inputs.archive_tag }}');
  assert.equal(recover.with.recovery, true);
  assert.equal(workflow['sdk-archive'].with.release_sha, '$' + '{{ needs.release-please.outputs.release_sha }}');
  assert.equal(workflow['sdk-archive'].with.recovery, undefined);
  assert.equal(recover.needs, undefined);
  assert.equal(archiveJob.steps[0].with.ref, '$' + '{{ github.sha }}');
  assert.equal(archiveJob.steps.find(s => s.with?.path === 'tagged').with.ref, 'refs/tags/$' + '{{ inputs.tag }}');
});

test('CLI updates require archive success and isolate write permissions', () => {
  const caller = workflow['cli-sdk-update'];
  assert.deepEqual(caller.needs, ['release-please', 'sdk-archive']);
  assert.deepEqual(caller.with, workflow['sdk-archive'].with);
  const { verify, propose } = cliUpdate.jobs;
  assert.equal(verify.if, "github.ref == 'refs/heads/main'");
  assert.deepEqual(verify.permissions ?? cliUpdate.permissions, { contents: 'read' });
  assert.equal(propose.needs, 'verify');
  assert.deepEqual(propose.permissions, { contents: 'write', 'pull-requests': 'write' });
  assert.deepEqual(caller.permissions, propose.permissions);
  assert.equal(verify.steps.find(s => s.id === 'upload').with.path.trim(),
    'cli/sdk.json\ncli/vendor/decodebox.mjs.gz');
});

function milestoneRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-tag-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'test');
  git('config', 'user.email', 'test@example.org');
  git('commit', '-q', '--allow-empty', '-m', 'main release');
  const sha = git('rev-parse', 'HEAD');
  git('tag', '-a', 'v0.4.0', '-m', 'milestone');
  return { dir, git, sha };
}

test('a CLI retry permits unrelated CLI changes on main but rejects unverified PR changes', t => {
  const { dir, git, sha } = milestoneRepo(t);
  const branch = 'refs/remotes/origin/cli-sdk/v0.4.0';
  const manifest = 'cli/sdk.json';
  const snapshot = 'cli/vendor/decodebox.mjs.gz';
  const files = [manifest, snapshot];
  fs.mkdirSync(path.join(dir, 'cli/vendor'), { recursive: true });
  fs.writeFileSync(path.join(dir, manifest), JSON.stringify({ engineVersion: '0.3.0' }));
  fs.writeFileSync(path.join(dir, snapshot), 'previous snapshot');
  fs.writeFileSync(path.join(dir, 'cli/README.md'), 'original CLI documentation');
  git('add', 'cli');
  git('commit', '-qm', 'existing CLI pin');
  const base = git('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(dir, manifest), JSON.stringify({ sourceCommit: sha }));
  fs.writeFileSync(path.join(dir, snapshot), 'snapshot');
  fs.cpSync(path.join(dir, 'cli'), path.join(dir, 'verified'), { recursive: true });
  git('add', 'cli');
  git('commit', '-qm', 'verified update');
  const update = git('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(dir, 'extra'), 'unrelated');
  git('add', 'extra');
  git('commit', '-qm', 'unexpected change');
  const extra = git('rev-parse', 'HEAD');
  git('switch', '-q', '--detach', update);
  fs.writeFileSync(path.join(dir, snapshot), 'unverified snapshot');
  git('add', '--', snapshot);
  git('commit', '-qm', 'different snapshot');
  const altered = git('rev-parse', 'HEAD');

  git('switch', '-q', '--detach', base);
  fs.writeFileSync(path.join(dir, 'cli/README.md'), 'new CLI documentation on main');
  git('add', 'cli/README.md');
  git('commit', '-qm', 'CLI documentation changed before the retry');

  const verification = () => {
    git('restore', '--source', update, '--', ...files);
    git('add', '--', ...files);
    const tree = git('write-tree', '--prefix=cli/');
    git('restore', '--staged', '--worktree', '--', ...files);
    return { VERIFIED_BASE: git('rev-parse', 'HEAD'), VERIFIED_TREE: tree };
  };

  const propose = cliUpdate.jobs.propose.steps.at(-1).run;
  const retry = (commit, verified) => {
    git('update-ref', branch, commit);
    const result = spawnSync('/bin/bash', ['-eo', 'pipefail', '-s'], { cwd: dir, encoding: 'utf8',
      input: 'gh() { if [[ $1 == api ]]; then echo 0; else echo "$1 $2"; fi; }\n' + propose,
      env: { PATH: process.env.PATH, RUNNER_TEMP: dir, RELEASE_TAG: 'v0.4.0', ...verified } });
    assert.ifError(result.error);
    return result;
  };
  const verified = verification();
  const clean = retry(update, verified);
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /pr create/);
  for (const commit of [extra, altered]) {
    const dirty = retry(commit, verified);
    assert.notEqual(dirty.status, 0);
    assert.doesNotMatch(dirty.stdout, /pr create/);
  }

  git('restore', '--staged', '--worktree', '--', ...files);
  git('switch', '-q', '--detach', base);
  fs.writeFileSync(path.join(dir, snapshot), 'different snapshot on main');
  git('add', '--', snapshot);
  git('commit', '-qm', 'SDK pin changed on main before the retry');
  const conflict = retry(update, verification());
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stdout, /cannot be merged into main/);
  assert.doesNotMatch(conflict.stdout, /pr create/);
});

test('only an exact tag on main can supply the archive build SHA', t => {
  const { dir, git, sha } = milestoneRepo(t);
  git('switch', '-qc', 'next');
  git('commit', '-q', '--allow-empty', '-m', 'outside main');
  git('tag', 'v0.5.0');
  const script = archiveJob.steps.find(s => s.id === 'release').run;
  const output = path.join(dir, 'output');
  // Isolate only the GitHub download, tested separately below.
  fs.mkdirSync(path.join(dir, '.github/scripts'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.github/scripts/verify-archive-release.cjs'),
    'if (process.env.TAG_SHA !== process.env.GITHUB_SHA) process.exitCode = 1;');
  const check = (tag, recovery, releaseSha, event, { input = script, skip = false } = {}) => {
    fs.writeFileSync(output, '');
    const r = spawnSync('/bin/bash', ['-eu', '-o', 'pipefail', '-s'], { cwd: dir, input,
      env: { PATH: process.env.PATH, GITHUB_EVENT_NAME: event, RECOVERY: recovery, RELEASE_TAG: tag,
        RELEASE_SHA: releaseSha, GITHUB_SHA: sha, GITHUB_OUTPUT: output }, encoding: 'utf8' });
    assert.ifError(r.error);
    assert.equal(fs.readFileSync(output, 'utf8'), r.status === 0 && !skip ? 'sha=' + sha + '\n' : '');
    return r.status;
  };
  assert.equal(check('v0.4.0', 'true', '', 'workflow_dispatch'), 0);
  assert.equal(check('v0.4.0', 'false', sha, 'push'), 0);
  for (const [tag, recovery, expected, event] of [['v0.4.0', 'false', '', 'push'],
    ['v0.4.0', 'false', 'b'.repeat(40), 'push'], ['v0.4.0', 'true', '', 'push'],
    ['v0.5.0', 'true', '', 'workflow_dispatch'], ['main', 'true', '', 'workflow_dispatch']]) {
    assert.notEqual(check(tag, recovery, expected, event), 0);
  }

  const verify = cliUpdate.jobs.verify.steps.find(s => s.id === 'release').run;
  git('switch', '-q', 'main');
  git('tag', 'v0.4.1');
  fs.mkdirSync(path.join(dir, 'cli'));
  const retry = (tag, current) => {
    fs.writeFileSync(path.join(dir, 'cli/sdk.json'), JSON.stringify({ engineVersion: current }));
    return check(tag, 'false', '', 'workflow_dispatch', { input: verify, skip: tag === 'v' + current });
  };
  assert.equal(retry('v0.4.0', '0.3.0'), 0);
  assert.equal(check('v0.4.0', 'false', sha, 'push', { input: verify }), 0);
  assert.notEqual(check('v0.4.0', 'false', 'b'.repeat(40), 'push', { input: verify }), 0);
  assert.equal(retry('v0.4.0', '0.4.0'), 0);
  assert.notEqual(retry('v0.4.0', '0.10.0'), 0);
  assert.notEqual(retry('v0.5.0', '0.3.0'), 0);
  assert.notEqual(retry('v0.4.1', '0.3.0'), 0);
});

test('archive recovery verifies release provenance and hashes the actual standalone download', async () => {
  const sha = 'a'.repeat(40), tag = 'v0.4.0';
  const asset = { id: 1, name: 'OWASP-DecodeBox-Standalone-' + tag + '.html', state: 'uploaded', size: 12,
    digest: 'sha256:' + 'b'.repeat(64) };
  const release = { id: 3, tag_name: tag, draft: false, prerelease: false, published_at: '2026-01-01T00:00:00Z',
    name: tag, body: '', target_commitish: sha, assets: [asset] };
  const verify = (changes = {}, digest = asset.digest, last = {}, selected = tag) => {
    let calls = 0;
    return verifyArchiveRelease(selected, sha, 'fixture/repo', (method, path) => {
      assert.equal(method, 'GET');
      assert.equal(path, 'releases/tags/' + tag);
      return { ...release, ...changes, ...(calls++ ? last : {}) };
    }, async (_, downloaded) => { assert.equal(downloaded.id, 1); return digest; });
  };
  await verify();
  for (const bad of [{ draft: true }, { prerelease: true }, { published_at: null }, { target_commitish: 'main' },
    { tag_name: 'v0.5.0' }, { assets: [] }, { assets: [asset, asset] }]) await assert.rejects(verify(bad));
  await assert.rejects(verify({}, 'wrong'), /digest/);
  await assert.rejects(verify({}, asset.digest, { assets: [{ ...asset, id: 9 }] }), /changed/);
  for (const excluded of ['v0.4.1', 'v0.4.0-rc.1', 'main', '0.4.0']) {
    await assert.rejects(verify({}, asset.digest, {}, excluded), /stable milestone/);
  }
});

test('archive publication requires a configured Pages URL for the remote byte check', () => {
  const publishIndex = archiveJob.steps.findIndex(s => s.name === 'Publish the archive');
  const ensureIndex = archiveJob.steps.findIndex(s => s.uses === './.github/actions/ensure-pages-build');
  const verifyIndex = archiveJob.steps.findIndex(s => s.name === 'Verify the archive served bytes');
  assert(publishIndex >= 0 && publishIndex < ensureIndex && ensureIndex < verifyIndex);
  const step = archiveJob.steps[publishIndex];
  const verify = archiveJob.steps[verifyIndex];
  assert.equal(verify.env.PAGES_URL, '$' + '{{ steps.publish.outputs.url }}');
  const fake = [
    'gh() { printf "%s" "$SETTINGS"; }',
    'node() { echo "publish attempted"; }',
  ].join('\n');
  const source = { branch: 'gh-pages', path: '/' };
  for (const [settings, valid] of [['', false], [{ source }, false], [{ source, html_url: '' }, false],
    [{ source, html_url: 'https://example.test/' }, true]]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-url-'));
    try {
      const output = path.join(dir, 'output');
      fs.writeFileSync(output, '');
      const result = spawnSync('/bin/bash', ['-eu', '-o', 'pipefail', '-s'], {
        input: fake + '\n' + step.run, encoding: 'utf8',
        env: { PATH: process.env.PATH, GITHUB_REPOSITORY: 'fixture/repo', RELEASE_TAG: 'v0.4.0',
          GITHUB_OUTPUT: output, SETTINGS: settings && JSON.stringify(settings) },
      });
      assert.ifError(result.error);
      assert.equal(result.stdout.includes('publish attempted'), valid);
      assert.equal(result.status === 0, valid, result.stderr);
      assert.equal(fs.readFileSync(output, 'utf8'), valid ? 'url=https://example.test/\n' : '');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  const verifyResult = spawnSync('/bin/bash', ['-eu', '-o', 'pipefail', '-s'], {
    input: ['npm() { [[ "${!#}" == "https://example.test/" ]]; }', 'sleep() { return 1; }', verify.run].join('\n'),
    encoding: 'utf8',
    env: { PATH: process.env.PATH, RELEASE_TAG: 'v0.4.0', PAGES_URL: 'https://example.test/' },
  });
  assert.ifError(verifyResult.error);
  assert.equal(verifyResult.status, 0, verifyResult.stderr);
});

test('Pages and milestone publication both require successful push CI and CodeQL for the source SHA', () => {
  const gate = './.github/actions/require-main-ci';
  const pages = YAML.parse(fs.readFileSync('.github/workflows/deploy-pages.yml', 'utf8'));
  const deploy = pages.jobs.deploy;
  assert.deepEqual(Object.keys(pages.on).sort(), ['workflow_dispatch', 'workflow_run']);
  assert.equal(deploy.needs, undefined);
  assert.deepEqual(pages.on.workflow_run, { workflows: ['CI'], types: ['completed'], branches: ['main'] });
  for (const predicate of ["github.event.workflow_run.event == 'push'", "github.event.workflow_run.conclusion == 'success'",
    'github.event.workflow_run.head_repository.full_name == github.repository', 'github.event.workflow_run.head_sha == github.sha']) {
    assert(deploy.if.includes(predicate));
  }
  const pagesGate = deploy.steps.find(s => s.uses === gate);
  assert.equal(pagesGate.if, undefined);
  assert.equal(pagesGate.with.sha, '$' + '{{ github.sha }}');
  assert.equal(archiveJob.steps.find(s => s.uses === gate).with.sha,
    '$' + '{{ steps.release.outputs.sha }}');
  const step = YAML.parse(fs.readFileSync(gate + '/action.yml', 'utf8')).runs.steps[0];
  const sha = 'a'.repeat(40);
  // Replace only the read-only Actions API. Exercise the same shell gate as publication.
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-gate-'));
  try {
    fs.writeFileSync(path.join(bin, 'gh'), [
      '#!/bin/bash',
      '[[ "$*" == *"event=push -f branch=main -f head_sha=$SOURCE_SHA"* ]] || exit 2',
      'case "$*" in *workflows/ci.yml/runs*) echo "$CI";; *workflows/codeql.yml/runs*) echo "$CODEQL";; *) exit 2;; esac',
      'exit "$API_EXIT"',
    ].join('\n'), { mode: 0o755 });
    const good = { head_sha: sha, head_repository: { full_name: 'fixture/repo' }, head_branch: 'main',
      event: 'push', status: 'completed', conclusion: 'success' };
    const response = run => JSON.stringify({ workflow_runs: run ? [run] : [] });
    const check = (ci, codeql, apiExit = 0, script = step.run) => spawnSync('/bin/bash', ['-eu', '-o', 'pipefail', '-s'], {
      input: script, encoding: 'utf8', env: { PATH: bin + ':/usr/bin:/bin', SOURCE_SHA: sha,
        GITHUB_REPOSITORY: 'fixture/repo', CI: response(ci), CODEQL: response(codeql), API_EXIT: String(apiExit) },
    });
    assert.equal(check(good, good).status, 0);
    for (const bad of [{ conclusion: 'failure' }, { conclusion: 'cancelled' }, { conclusion: null },
      { head_sha: 'b'.repeat(40) }, { head_branch: 'next' }, { event: 'pull_request' }, { status: 'success' }]) {
      for (const [ci, ql] of [[good, { ...good, ...bad }], [{ ...good, ...bad }, good]]) {
        assert.notEqual(check(ci, ql).status, 0);
      }
    }
    assert.notEqual(check(good, good, 3).status, 0);
    const short = step.run.replace('45 * 60', '1');
    assert.notEqual(short, step.run);
    for (const queued of [null, { ...good, status: 'queued' }]) {
      const result = check(good, queued, 0, short);
      assert.equal(result.status, 1);
      assert.match(result.stdout, /Timed out/);
    }
  } finally { fs.rmSync(bin, { recursive: true, force: true }); }
});

test('Pages verification enforces one budget for propagation and browser execution', t => {
  const { deploy } = YAML.parse(fs.readFileSync('.github/workflows/deploy-pages.yml', 'utf8')).jobs;
  const step = deploy.steps.at(-1);
  assert(step['timeout-minutes'] < deploy['timeout-minutes']);
  assert(step.run.includes('timeout -k 5 "$budget" bash'));

  const bin = fs.mkdtempSync('/tmp/pages-verify-');
  t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
  const operations = path.join(bin, 'dist/docs/operations');
  const log = path.join(bin, 'calls');
  const propagated = path.join(bin, 'propagated');
  fs.mkdirSync(operations, { recursive: true });
  fs.writeFileSync(path.join(operations, '../index.html'), 'landing bytes');
  fs.writeFileSync(path.join(operations, 'index.html'), 'catalogue bytes');
  const script = (name, body) => fs.writeFileSync(path.join(bin, name), '#!/bin/bash\nset -eu\n' + body, { mode: 0o755 });
  script('date', 'echo 1000');
  script('gh', `printf '{"source":{"branch":"gh-pages","path":"/"},"html_url":"%s"}' "$SITE"`);
  script('npm', `echo sdk >> calls
[[ "$*" == "run check:sdk-dist -- --site $RUNNER_TEMP/published $SITE" ]]
exit "$SDK_STATUS"`);
  script('curl', `[[ $# == 8 && $1 == -fsS && $2 == --max-time && $3 == 30 && $4 == -o && $6 == -w && $7 == "%{http_code}" ]]
case "$8" in
  "$EXPECTED_BASE/docs/") echo landing >> calls; body=$LANDING ;;
  "$EXPECTED_BASE/docs/operations/from-base64.html")
    echo operation >> calls
    body=$OPERATION
    if [[ $RETRY == propagate && ! -e propagated ]]; then body=stale; fi ;;
  *) echo "Unexpected URL: $8" >&2; exit 2 ;;
esac
[[ "$body" != missing ]] || exit 22
printf '%s' "$body" > "$5"
printf '%s' "$HTTP_STATUS"`);
  script('node', `case "$1" in
  scripts/check-sdk-browser.mjs) echo sdk-browser >> calls; [[ $# == 2 ]] ;;
  docs/scripts/check-browser.mjs) echo portal-browser >> calls; [[ $# == 3 && $3 == from-base64.html ]] ;;
  *) exit 2 ;;
esac
[[ "$2" == "$EXPECTED_BASE/" ]]
if [[ "$1" == "$SLOW_BROWSER" ]]; then exec /bin/sleep 20; fi
if [[ "$1" == "$FAIL_BROWSER" ]]; then exit 1; fi`);
  script('sleep', `[[ "$1" == 20 ]]
echo retry >> calls
case "$RETRY" in
  propagate) [[ ! -e propagated ]] && touch propagated ;;
  timeout) exec /bin/sleep 20 ;;
  *) exit 1 ;;
esac`);

  const project = 'https://example.test/DecodeBox';
  function run(env, status, calls) {
    fs.writeFileSync(log, '');
    fs.rmSync(propagated, { force: true });
    const result = spawnSync('/bin/bash', ['-eu', '-o', 'pipefail', '-s'], {
      input: step.run, cwd: bin, encoding: 'utf8', timeout: 8000,
      env: { PATH: bin + ':/usr/bin:/bin', RUNNER_TEMP: bin, GITHUB_REPOSITORY: 'fixture/repo',
        SITE: project + '/', EXPECTED_BASE: project, SDK_STATUS: '0', HTTP_STATUS: '200', FAIL_BROWSER: '', SLOW_BROWSER: '',
        LANDING: 'landing bytes', OPERATION: 'operation bytes', RETRY: 'stop', PAGES_DEADLINE: '1010', ...env },
    });
    assert.ifError(result.error);
    assert.equal(result.status, status, result.stderr + result.stdout);
    assert.equal(result.stdout.includes('is serving this build'), status === 0);
    assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split(/\n/).filter(Boolean), calls);
    return result;
  }

  assert.match(run({}, 1, []).stdout, /No generated operation page/);
  fs.writeFileSync(path.join(operations, 'from-base64.html'), 'operation bytes');
  const pages = ['sdk', 'landing', 'operation'];
  const success = [...pages, 'sdk-browser', 'portal-browser'];
  run({}, 0, success);
  run({ SITE: project }, 0, success);
  run({ SITE: 'https://example.test/', EXPECTED_BASE: 'https://example.test' }, 0, success);
  for (const body of ['missing', 'stale']) {
    run({ LANDING: body }, 1, ['sdk', 'landing', 'retry']);
    run({ OPERATION: body }, 1, [...pages, 'retry']);
  }
  run({ HTTP_STATUS: '302' }, 1, ['sdk', 'landing', 'retry']);
  run({ RETRY: 'propagate' }, 0, [...pages, 'retry', ...success]);
  run({ SDK_STATUS: '1' }, 1, ['sdk', 'retry']);
  run({ FAIL_BROWSER: 'scripts/check-sdk-browser.mjs' }, 1, [...pages, 'sdk-browser']);
  run({ FAIL_BROWSER: 'docs/scripts/check-browser.mjs' }, 1, success);
  run({ PAGES_DEADLINE: '999' }, 1, []);
  run({ OPERATION: 'stale', PAGES_DEADLINE: '1001', RETRY: 'timeout' }, 1, [...pages, 'retry']);
  run({ SLOW_BROWSER: 'docs/scripts/check-browser.mjs', PAGES_DEADLINE: '1001' }, 1, success);
});
