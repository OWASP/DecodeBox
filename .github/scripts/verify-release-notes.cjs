const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Manifest, registerChangelogNotes } = require('release-please');
const { buildStrategy } = require('release-please/build/src/factory');
const { TagName } = require('release-please/build/src/util/tag-name');
const { parseConventionalCommits } = require('release-please/build/src/commit');
const { Changelog } = require('release-please/build/src/updaters/changelog');
const { PullRequestBody } = require('release-please/build/src/util/pull-request-body');
const { buildNotes: renderNotes } = require('./release-notes.cjs');
const { publishReleaseNotes } = require('./publish-release-notes.cjs');

// Model the repository's merged PR records at the GitHub API boundary.
const mergeShas = { 25: 'f86d350b9a56f8e982140c2fc1a51eb606e34b39', 27: 'a'.repeat(40),
  31: 'a'.repeat(40), 32: 'c'.repeat(40), 33: 'd'.repeat(40), 34: 'e'.repeat(40),
  35: 'f'.repeat(40), 36: '1'.repeat(40) };
const pull = number => ({ number, merged_at: '2026-11-20T00:00:00Z',
  merge_commit_sha: mergeShas[number], base: { ref: 'main', repo: { full_name: 'OWASP/DecodeBox' } } });
const buildNotes = (commits, options) => renderNotes(commits, options, pull);

// Exercise the actual publication entry point. Only GitHub's HTTP boundary is mocked.
async function testPublication(options) {
  const repository = 'OWASP/DecodeBox';
  const url = 'https://github.com/' + repository;
  function change(message, number, digit) {
    const sha = digit.repeat(40);
    return { sha, message, pullRequest: { number, mergeCommitOid: mergeShas[number], baseBranchName: 'main', body: '' } };
  }
  const optionsFor = version => ({
    ...options, version, previousTag: 'v0.1.1', currentTag: 'v' + version,
  });
  const fix = change('fix(ui): restore the folder preference', 31, 'a');
  const fixes = await buildNotes(parseConventionalCommits([fix]), optionsFor('0.1.2'));
  const changes = await buildNotes(parseConventionalCommits([
    fix, change('fix: preserve existing settings', 31, 'b'),
    change('feat(data): accept another format\n\nBREAKING CHANGE: update the input format', 32, 'c'),
    change('perf: reduce processing time (#33)', 33, 'd'),
    change('security: validate imported recipes', 34, 'e'),
    change('deps: update the parser', 35, 'f'),
    change('docs: update an internal checklist', 36, '1'),
    { sha: '2'.repeat(40), message: 'fix: handle empty files', pullRequest: { number: 39, baseBranchName: 'main', body: '' } },
  ]), optionsFor('0.2.0'));
  const expected = "## What's Changed";
  const first = (login, number) => `* @${login} made their first contribution in ${url}/pull/${number}`;
  const nativeChanges = `## What's Changed\n* An unrelated label-based title by @regular in ${url}/pull/31\n* Another by @regular in ${url}/pull/33`;
  const native = [nativeChanges, '## New Contributors', first('new-user', 32), first('NEW-USER', 32),
    first('incorrect', 31), first('new-user', 37).replace(repository, 'another/project'),
    first('unavailable', 38), first('another-user', 34), '**Full Changelog**: ...'].join('\n');
  async function exercise(original, generated, settings = {}) {
    const { releaseData } = PullRequestBody.parse('Proposed release.\n\n---\n\n' + original + '\n\n---\n\nRelease footer.');
    const tag = 'v' + releaseData[0].version.toString();
    const digest = 'sha256:' + 'a'.repeat(64);
    const input = { repository, tag, version: tag.slice(1), id: '901', title: tag,
      original: releaseData[0].notes, digest, ...settings };
    const release = { id: 901, tag_name: tag, name: tag, draft: false, published_at: '2026-11-20T01:00:00Z',
      body: settings.liveBody ?? original, assets: [{ id: 22, name: 'OWASP-DecodeBox-Standalone-' + tag + '.html',
        state: 'uploaded', size: 128, digest }] };
    const calls = [], warnings = [];
    let saved;
    const api = async (method, path, payload) => {
      calls.push([method, path]);
      if (method === 'POST' && path === 'releases/generate-notes') {
        assert.deepEqual(payload, { previous_tag_name: 'v0.1.1', tag_name: tag });
        if (generated instanceof Error) throw generated;
        return { body: generated };
      }
      const included = tag === 'v0.2.0' ? [31, 32, 33, 34, 35, 36] : [31];
      if (method === 'GET' && path === `compare/v0.1.1...${tag}?per_page=100&page=1`)
        return { status: 'ahead', total_commits: included.length, commits: included.map(n => ({ sha: mergeShas[n] })) };
      const association = /^commits\/([a-f0-9]{40})\/pulls\?per_page=100&page=1$/.exec(path);
      if (method === 'GET' && association) {
        const number = included.find(n => mergeShas[n] === association[1]);
        assert(number, 'unexpected commit lookup');
        const login = { 31: 'regular', 32: 'new-user', 33: 'regular', 34: 'another-user',
          35: 'dependabot[bot]', 36: 'docs-author' }[number];
        const pr = { ...pull(number), user: { login, html_url: 'https://github.com/' +
          (number === 35 ? 'apps/dependabot' : login) } };
        return [pr, pr, { ...pr, number: 37, merge_commit_sha: '9'.repeat(40) },
          { ...pr, number: 38, merged_at: null }, { ...pr, number: 40, base: { ref: 'other' } },
          { ...pr, number: 41, base: { ref: 'main', repo: { full_name: 'another/project' } } },
          { ...pr, number: 42, user: null }, { ...pr, number: 43, user: { login, html_url: 'https://example.org/' } }];
      }
      assert.equal(path, 'releases/901');
      if (method === 'GET') return { ...release };
      assert.equal(method, 'PATCH');
      saved = payload;
      return { ...Object.assign(release, payload) };
    };
    await publishReleaseNotes({ ...input, mode: 'baseline' }, api);
    const body = await publishReleaseNotes({ ...input, mode: 'format' }, api, warning => warnings.push(warning));
    assert.deepEqual(saved, { name: 'OWASP DecodeBox ' + tag, body });
    return { body, calls, warnings };
  }
  const full = await exercise(changes, native);
  const [main, credits] = full.body.split('## New Contributors');
  for (const section of ['Added', 'Changed', 'Fixed', 'Security', 'Maintenance']) assert(main.includes('### ' + section));
  assert(main.includes('BREAKING CHANGES') && main.includes('update the input format') && main.includes('**data:**'));
  assert(main.includes('v0.1.1...v0.2.0') && main.includes('handle empty files') && !main.includes('/pull/39'));
  assert(!main.includes('internal checklist') && !main.includes('unrelated label-based title'));
  assert.equal(main.split(url + '/pull/31)').length - 1, 1, 'one PR link for two distinct fixes');
  assert.equal((main.match(/\[#33\]/g) || []).length, 1, 'squash title already references its PR');
  assert(main.includes('[#33](' + url + '/pull/33)'));
  assert(main.includes('[#31](' + url + '/pull/31) by [@regular](https://github.com/regular)'));
  assert(main.includes('[#33](' + url + '/pull/33) by [@regular](https://github.com/regular)'));
  assert(main.includes('by [@dependabot[bot]](https://github.com/apps/dependabot)'));
  assert(main.includes('### Other merged pull requests\n\n- [#36](' + url + '/pull/36) by [@docs-author](https://github.com/docs-author)'));
  assert(!/\/pull\/(?:37|38|40|41|42|43)\)/.test(main));
  assert(credits.includes('[@new-user](https://github.com/new-user) made their first contribution in [#32](' + url + '/pull/32)'));
  assert(credits.includes('@another-user') && !credits.includes('@regular') && !credits.includes('@incorrect'));
  assert.equal((credits.match(/made their first contribution/g) || []).length, 2);
  assert.equal(full.calls.filter(([, path]) => path === `commits/${mergeShas[32]}/pulls?per_page=100&page=1`).length, 1);
  assert(full.warnings.some(message => message.includes('PR #31')));
  assert(full.warnings.some(message => message.includes('No verified GitHub profile for PR #42')));
  for (const text of [expected, '## New Contributors', '## Standalone Edition']) assert.equal(full.body.split(text).length, 2);
  assert(full.body.includes('OWASP-DecodeBox-Standalone-v0.2.0.html') && full.body.includes('open it in your browser'));
  assert(full.body.includes('offline') && full.body.includes('locally') && full.body.includes('no installation or server'));
  for (const metadata of [
    nativeChanges,
    '## New Contributors\n' + first('incorrect', 31),
    '## New Contributors\n' + first('regular', 37), // Associated PR, merge outside the tag range.
    ['## New Contributors', first('new-user', 32), first('new-user', 34)].join('\n'),
    ['## New Contributors', first('new-user', 32), first('another-user', 32)].join('\n'),
    ['## New Contributors', first('new-user', 32), '## New Contributors'].join('\n'),
    new Error('rate limited'), null,
  ]) {
    const result = await exercise(fixes, metadata);
    assert(result.body.includes('### Fixed') && !result.body.includes('### Added') && !result.body.includes('## New Contributors'));
    assert(result.body.includes('OWASP-DecodeBox-Standalone-v0.1.2.html'));
    assert(result.body.includes('by [@regular](https://github.com/regular)'));
    if (typeof metadata !== 'string') assert(result.warnings.length);
  }
  for (const tag of ['v0.1.0', 'v0.1.1']) await assert.rejects(exercise(fixes, native, { tag }), /protected/);
  await assert.rejects(exercise(fixes, nativeChanges, { liveBody: 'A maintainer edited these notes.' }), /creation response/);
  return full.body;
}

// Use the pinned node strategy and its actual package and changelog updaters.
async function testSdkReleaseLifecycle() {
  const github = {
    repository: { owner: 'OWASP', repo: 'DecodeBox', defaultBranch: 'main' },
    getFileJson: async file => JSON.parse(fs.readFileSync(file, 'utf8')),
    getFileContentsOnBranch: async file => ({ parsedContent: fs.readFileSync(file, 'utf8') }),
  };
  const manifest = await Manifest.fromManifest(github, 'main');
  registerChangelogNotes('default', () => ({ buildNotes }));
  const strategy = await buildStrategy({ ...manifest.repositoryConfig['.'], github, path: '.', targetBranch: 'main' });
  const propose = (prior, message) => strategy.buildReleasePullRequest(
    parseConventionalCommits([{ sha: 'b'.repeat(40), message }]),
    { tag: TagName.parse('v' + prior), sha: 'a'.repeat(40) });
  const base = '# Changelog\n\n## Previous release\n\n- Existing history.\n';
  for (const [prior, message, version, section, milestone] of [
    ['0.3.3', 'fix: restore an operation', '0.3.4', 'Fixed', false],
    ['0.3.3', 'feat: add an operation', '0.4.0', 'Added', true],
    ['0.4.0', 'fix: restore an operation', '0.4.1', 'Fixed', false],
    ['0.4.1', 'feat: add an operation', '0.5.0', 'Added', true],
  ]) {
    const render = async () => {
      const pr = await propose(prior, message);
      assert.equal(pr.version.toString(), version);
      assert.equal(pr.title.toString(), 'chore(release): OWASP DecodeBox v' + version);
      const update = file => pr.updates.find(item => item.path === file).updater;
      assert.equal(JSON.parse(update('package.json').updateContent(JSON.stringify({ version: prior }))).version, version);
      return update('CHANGELOG.md').updateContent(base);
    };
    const changelog = await render();
    assert.equal(await render(), changelog, 'regenerating a pending PR must produce identical notes');
    assert(changelog.includes('[' + version + ']') && changelog.includes('### ' + section));
    assert(changelog.includes(message.split(': ')[1]) && changelog.endsWith(base.slice(base.indexOf('##'))));
    assert.equal(changelog.split('### SDK Distribution').length - 1, Number(milestone));
    if (milestone) {
      const section = changelog.slice(changelog.indexOf('### SDK Distribution')).split('\n## ')[0];
      // One entry: the released version and the stable directory, never a
      // version-specific archive path or an individual asset link.
      assert.equal(section.trim(), '### SDK Distribution\n\n- SDK archive for version `' + version +
        '` is available in the [SDK v1 directory](https://github.com/OWASP/DecodeBox/tree/gh-pages/sdk/v1).');
      assert.equal(section.trim().split('\n\n').length, 2);
      assert.equal(section.split('\n- ').length, 2);
      assert(!changelog.includes('/sdk/v1/' + version + '/'));
      assert(!/decodebox\.(?:js|mjs|d\.mts)|SHA256SUMS/.test(changelog));
    } else {
      assert(!changelog.includes('SDK archive for version') && !changelog.includes('/sdk/v1/'));
    }
  }
  assert.equal(await propose('0.3.3', 'chore(release): OWASP DecodeBox v0.4.0'), undefined);
}

async function test() {
  await testSdkReleaseLifecycle();
  // Both messages are from PR #25. The abbreviated source SHA also reproduces the Aspell error.
  const source = '25e50aee69509511979e2c53b622a6bb89bd0d29';
  const merge = 'f86d350b9a56f8e982140c2fc1a51eb606e34b39';
  const title = 'fix: improve sidebar quick-access defaults';
  const pullRequest = { number: 25, mergeCommitOid: merge, baseBranchName: 'main', body: '' };
  const raw = [
    { sha: merge, message: 'Merge pull request #25 from OWASP/fix/sidebar-quick-access-defaults\n\n' + title, pullRequest },
    { sha: source, message: title, pullRequest },
  ];
  const commits = parseConventionalCommits(raw);
  assert.equal(commits.length, 2, 'the merge body and original commit are both parsed');
  const options = {
    owner: 'OWASP', repository: 'DecodeBox', version: '0.1.1', previousTag: 'v0.1.0', currentTag: 'v0.1.1',
    changelogSections: JSON.parse(fs.readFileSync('release-please-config.json'))['changelog-sections'],
  };
  const first = await buildNotes(commits, options);
  assert.equal(first.split('improve sidebar quick-access defaults').length - 1, 1);
  for (const patch of [{ merged_at: null }, { base: { ref: 'main', repo: { full_name: 'other/repo' } } },
    { base: { ref: 'next', repo: { full_name: 'OWASP/DecodeBox' } } }, { merge_commit_sha: source }]) {
    const rejected = await renderNotes(commits, options, n => ({ ...pull(n), ...patch }));
    assert(!rejected.includes('/pull/25)') && rejected.includes(source));
  }
  assert(first.includes('[`25e50ae`](https://github.com/OWASP/DecodeBox/commit/' + source + ')'));
  assert(!first.includes(merge));
  assert.equal(first.split('/pull/25)').length - 1, 1);
  const separatePR = { ...raw[1], sha: 'a'.repeat(40), pullRequest: { number: 27, body: '', mergeCommitOid: 'a'.repeat(40) } };
  const scoped = await buildNotes(parseConventionalCommits([...raw, separatePR]), options);
  assert.equal(scoped.split('improve sidebar quick-access defaults').length - 1, 2, 'distinct PRs retain their notes');
  const breaking = { ...raw[0], message: title + '\n\nBREAKING CHANGE: read the new format' };
  const distinct = await buildNotes(parseConventionalCommits([breaking, raw[1]]), options);
  assert(distinct.includes('read the new format') && distinct.includes(merge) && distinct.includes(source));
  const uniqueMerge = { ...raw[0], message: 'fix: resolve a separate integration issue' };
  assert((await buildNotes(parseConventionalCommits([uniqueMerge, raw[1]]), options)).includes(merge));

  const second = await buildNotes(parseConventionalCommits([
    { sha: 'b'.repeat(40), message: 'feat(ui): add another format\n\nBREAKING CHANGE: use the new format' },
    { sha: 'c'.repeat(40), message: 'fix: retain links\n\nCloses #25' },
  ]), { ...options, version: '0.2.0', previousTag: 'v0.1.1', currentTag: 'v0.2.0' });
  assert(second.includes('BREAKING') && second.includes('### Added') && second.includes('### Fixed'));
  assert(second.includes('/issues/25'));
  const historical = '# Changelog\n\n## [0.1.0] - 2026-11-20\n\n### Fixed\n\n- A manual entry.\n';
  let changelog = historical;
  for (const notes of [first, second]) {
    const body = PullRequestBody.parse('Proposed release.\n\n---\n\n' + notes + '\n\n---\n\nRelease footer.');
    assert.equal(body.releaseData[0].notes, notes);
    changelog = new Changelog({ changelogEntry: notes }).updateContent(changelog);
  }
  assert(changelog.endsWith(historical.slice(historical.indexOf('##'))));
  assert(!changelog.includes('\n\n\n') && !/^\* /m.test(changelog));
  if (process.argv[2]) fs.writeFileSync(process.argv[2], changelog);
  const release = await testPublication(options);
  if (process.argv[3]) fs.writeFileSync(process.argv[3], release + '\n');
  console.log('Release Please merge provenance, Markdown, release body and successive changelog updates passed.');
}

test().catch(error => { console.error(error); process.exitCode = 1; });
