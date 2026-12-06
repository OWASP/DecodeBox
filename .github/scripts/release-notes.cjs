const { GitHub, Manifest, registerChangelogNotes } = require('release-please');
const { DefaultChangelogNotes } = require('release-please/build/src/changelog-notes/default');
const { githubApi } = require('./publish-release-notes.cjs');
const conventionalPreset = require('conventional-changelog-conventionalcommits');

// GitHub associates both the merge and its source commits with the same PR.
// Prefer the source link for a repeated note. Other PRs, scopes, breaking
// changes and issue references keep their own entries.
function uniqueNotes(commits) {
  const notes = new Map();
  for (const commit of commits) {
    const pr = commit.pullRequest;
    const key = JSON.stringify([pr?.number ?? commit.sha, commit.message, commit.notes, commit.references]);
    const previous = notes.get(key);
    if (!previous || (pr && previous.sha === pr.mergeCommitOid && commit.sha !== previous.sha)) {
      notes.set(key, commit);
    }
  }
  return [...notes.values()];
}

// Use the upstream renderer for scopes, issues, escaping and breaking notes.
// Change its template punctuation, never the contributor's Markdown.
async function buildNotes(commits, options, lookupPull) {
  const { writerOpts } = await conventionalPreset();
  const renderer = new DefaultChangelogNotes({
    mainTemplate: writerOpts.mainTemplate
      .replace('{{> header}}\n\n', '{{> header}}\n')
      .replace('{{/each}}\n\n{{/each}}', '{{/each}}\n{{/each}}')
      .replace(/^\* /gm, '- '),
    commitPartial: writerOpts.commitPartial.replace(/^\*/, '-')
      .replace('[{{shortHash}}]', '[`{{shortHash}}`]'),
  });
  // An associated PR can belong to a different base. Confirm the association
  // before it affects deduplication or adds a citation to the changelog.
  const verified = [];
  const pulls = new Map();
  const repository = `${options.owner}/${options.repository}`;
  for (const commit of commits) {
    const pr = commit.pullRequest;
    let matches = false;
    if (pr?.baseBranchName === 'main' && Number.isSafeInteger(pr.number) && pr.number > 0 &&
        /^[a-f0-9]{40}$/.test(pr.mergeCommitOid)) {
      if (!pulls.has(pr.number)) {
        try { pulls.set(pr.number, await lookupPull(pr.number)); }
        catch { console.warn(`Could not verify PR #${pr.number}; keeping the commit citation.`); pulls.set(pr.number, null); }
      }
      const actual = pulls.get(pr.number);
      matches = actual?.number === pr.number && Number.isFinite(Date.parse(actual.merged_at)) &&
        actual.base?.ref === 'main' && actual.base.repo?.full_name === repository &&
        actual.merge_commit_sha === pr.mergeCommitOid;
    }
    verified.push(matches || !pr ? commit : { ...commit, pullRequest: undefined });
  }
  const changes = uniqueNotes(verified);
  const notes = await renderer.buildNotes(changes, options);
  const repo = `${options.host || 'https://github.com'}/${options.owner}/${options.repository}`;
  const mergedPRs = new Map(changes
    .filter(({ pullRequest: pr }) => pr?.mergeCommitOid && pr.baseBranchName === 'main')
    .map(commit => [commit.sha, commit.pullRequest.number]));

  // Only annotate citations the renderer kept. A squash subject or issue footer
  // can already contain a link to the same PR (GitHub also resolves /issues/N).
  const numbers = new Set(mergedPRs.values());
  const linked = new Set();
  const withPRLinks = notes.replace(/\]\(([^\s)]+)\/(?:pull|issues)\/(\d+)\)/g, (link, host, id) => {
    if (host !== repo || !numbers.has(Number(id))) return link;
    linked.add(Number(id));
    return `](${repo}/pull/${id})`;
  });
  const entry = withPRLinks.replace(/\[`[0-9a-f]{7}`\]\(([^\s)]+)\/commit\/([0-9a-f]{40})\)/g,
    (citation, host, sha) => {
      const number = mergedPRs.get(sha);
      if (host !== repo || !Number.isSafeInteger(number) || number <= 0 || linked.has(number)) return citation;
      linked.add(number);
      return `${citation}, [#${number}](${repo}/pull/${number})`;
    });
  const { archivePathFor, isArchiveReleaseVersion } = await import('../../scripts/sdk-paths.mjs');
  // Release Please treats a header-only entry as empty. Keep that decision intact.
  if (!isArchiveReleaseVersion(options.version) || !entry.trim().includes('\n')) return entry;
  const path = archivePathFor(options.version) + '/';
  // The archive directory is stable across releases; only the asset URLs carry the version.
  const base = path.replace(/[^/]+\/$/, '');
  const url = 'https://decodebox.owasp.org' + path;
  return [
    entry.trimEnd(), '', '### SDK Distribution', '',
    `- Official archive base path: \`${base}\``,
    `- [Classic SDK](${url}decodebox.js)`,
    `- [ES module](${url}decodebox.mjs)`,
    `- [TypeScript declarations](${url}decodebox.d.mts)`,
    `- [SHA-256 manifest](${url}SHA256SUMS)`,
  ].join('\n');
}

async function updateReleasePR() {
  const [owner, repo] = process.env.GITHUB_REPOSITORY.split('/');
  const github = await GitHub.create({ owner, repo, token: process.env.GH_TOKEN });
  const api = githubApi(process.env.GITHUB_REPOSITORY);
  registerChangelogNotes('default', () => ({
    buildNotes: (commits, options) => buildNotes(commits, options, n => api('GET', 'pulls/' + n)),
  }));
  const manifest = await Manifest.fromManifest(github, github.repository.defaultBranch,
    'release-please-config.json', '.release-please-manifest.json', { skipLabeling: true });
  await manifest.createPullRequests();
}

module.exports = { buildNotes };
if (require.main === module) updateReleasePR().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
