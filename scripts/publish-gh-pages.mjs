import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { aliases, archivePathFor, OBSOLETE_ARCHIVE_DIRS, stagingDir as defaultStage } from './sdk-paths.mjs';
import { assertDirectoryPath, collectRegularFiles, verifySha256Manifest, writeVerifiedFiles } from './sdk-integrity.mjs';

const pagesRef = 'refs/heads/gh-pages';

// ls-tree quotes unusual names in Git's mktree format. Keep each untouched entry
// (mode, type, object ID and name) intact without checking out its contents.
function treeEntries(git, tree) {
  return new Map(git('ls-tree', tree).split('\n').filter(Boolean)
    .map(line => [line.slice(line.indexOf('\t') + 1), line]));
}

function treeEntry(name, oid) {
  return '040000 tree ' + oid + '\t' + name;
}

function preserveArchiveTrees(git, makeTree, latest) {
  if (!git('ls-tree', '-d', 'FETCH_HEAD', '--', 'sdk')) return latest;
  const sdk = treeEntries(git, latest + ':sdk');
  for (const [series, entry] of treeEntries(git, 'FETCH_HEAD:sdk')) {
    if (!/^v\d+$/.test(series) || !entry.startsWith('040000 tree ')) continue;
    if (sdk.has(series)) {
      // Only the newly staged alias entries replace children of an existing series.
      const published = treeEntries(git, 'FETCH_HEAD:sdk/' + series);
      for (const [name, alias] of treeEntries(git, latest + ':sdk/' + series)) published.set(name, alias);
      sdk.set(series, treeEntry(series, makeTree(published)));
    } else {
      sdk.set(series, entry);
    }
  }
  const root = treeEntries(git, latest);
  root.set('sdk', treeEntry('sdk', makeTree(sdk)));
  return makeTree(root);
}

const sdkAliases = Object.values(aliases).flat().filter(path => path.startsWith('/sdk/'));

async function stageLatest({ git, cwd, distDir, stagingDir, domain, makeTree, checkStaticFiles }) {
  // Only visit current alias paths and their parent directories in a reused dist/sdk.
  const dist = await collectRegularFiles(distDir, {
    skip: path => path.startsWith('sdk/') &&
      !sdkAliases.some(alias => alias === '/' + path || alias.startsWith('/' + path + '/')),
  });
  for (const name of ['index.html', 'decodebox.html']) {
    if (!dist.get(name)?.length) throw new Error('Missing or empty ' + name);
  }
  const { files } = await verifySha256Manifest(stagingDir);
  for (const [file, paths] of Object.entries(aliases)) {
    for (const path of paths) {
      if (!dist.get(path.slice(1))?.equals(files.get(file))) {
        throw new Error(path + ' differs from staged ' + file);
      }
    }
  }
  dist.delete('CNAME');
  if (domain) dist.set('CNAME', Buffer.from(domain + '\n'));
  else if (git('ls-tree', 'FETCH_HEAD', '--', 'CNAME')) {
    dist.set('CNAME', Buffer.from(git('show', 'FETCH_HEAD:CNAME')));
  }
  dist.set('.nojekyll', Buffer.alloc(0));
  await writeVerifiedFiles(cwd, dist);
  git('add', '--force', '--all');

  checkStaticFiles();
  return preserveArchiveTrees(git, makeTree, git('write-tree').trim());
}

async function stageArchive({ git, cwd, archiveRoot, release, checkStaticFiles }) {
  const path = archivePathFor(release).slice(1);
  await assertDirectoryPath(archiveRoot, path);
  const { files } = await verifySha256Manifest(join(archiveRoot, path));
  await writeVerifiedFiles(join(cwd, path), files, { exclusive: true });
  git('add', '--force', '--', path);
  checkStaticFiles();
  const candidate = git('write-tree').trim();
  const archiveTree = git('rev-parse', candidate + ':' + path).trim();
  const existing = git('ls-tree', 'FETCH_HEAD', '--', path);
  if (existing && git('rev-parse', 'FETCH_HEAD:' + path).trim() !== archiveTree) {
    throw new Error('Refusing to overwrite existing official SDK archive /' + path);
  }
  // Start with the entire published index, then graft just the missing archive.
  git('read-tree', 'FETCH_HEAD');
  if (!existing) git('read-tree', '--prefix=' + path + '/', archiveTree);
  return git('write-tree').trim();
}

export async function publishToGhPages({
  mode, release, distDir = 'dist', stagingDir = defaultStage, archiveRoot = 'dist',
  domain = '', remote, repo, commitMessage = 'Deploy gh-pages', verifyDir,
  retryDelayMs = 2000, onBeforePush, log = console.log,
}) {
  if (!['latest', 'archive', 'retire-obsolete'].includes(mode)) throw new Error('Invalid publication mode: ' + mode);
  if (mode === 'archive') archivePathFor(release);
  const url = remote ?? ('https://x-access-token@github.com/' + repo + '.git');
  const scratch = await mkdtemp(join(tmpdir(), 'decodebox-pages-'));
  try {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    if (!remote) {
      if (!repo || !env.GH_TOKEN) throw new Error('Repository and GH_TOKEN required to publish.');
      // The token stays out of argv, remote configuration, and the helper file.
      env.GIT_ASKPASS = join(scratch, 'askpass.sh');
      await writeFile(env.GIT_ASKPASS, '#!/bin/sh\nprintf "%s\\n" "$GH_TOKEN"\n', { mode: 0o700 });
    }
    for (let attempt = 1; attempt <= 5; attempt++) {
      const cwd = join(scratch, String(attempt));
      await mkdir(cwd);
      const opts = { cwd, env, encoding: 'utf8' };
      const git = (...args) => execFileSync('git', ['--literal-pathspecs', ...args], opts);
      git('init', '--quiet');
      git('config', 'core.autocrlf', 'false');
      git('config', 'core.quotePath', 'true');
      git('config', 'user.name', 'github-actions[bot]');
      git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com');
      git('remote', 'add', 'pages', url);
      git('config', 'remote.pages.promisor', 'true');
      git('config', 'remote.pages.partialclonefilter', 'blob:none');
      git('fetch', '--quiet', '--no-tags', '--depth=1', '--filter=blob:none', 'pages', pagesRef);
      const expectedOid = git('rev-parse', 'FETCH_HEAD').trim();
      function checkStaticFiles() {
        // Scan only the new site or the new archive, before composing the final tree.
        const cdn = spawnSync('git', ['grep', '--cached', '-IlE', 'https?://(cdn|unpkg|jsdelivr)',
          '--', '*.js', '*.html'], opts);
        if (cdn.status !== 1) throw new Error('Static CDN check failed: ' + (cdn.stdout || cdn.stderr || cdn.error));
      }
      let tree;
      if (mode === 'latest') {
        // All IDs come from Git trees. Reuse opaque objects without fetching their blobs.
        const makeTree = entries => execFileSync('git', ['mktree', '--missing'], {
          ...opts, input: [...entries.values()].join('\n') + '\n',
        }).trim();
        tree = await stageLatest({ git, cwd, distDir, stagingDir, domain, makeTree, checkStaticFiles });
      } else if (mode === 'archive') {
        tree = await stageArchive({ git, cwd, archiveRoot, release, checkStaticFiles });
      } else {
        // The scratch index starts at the published tree. No caller-supplied paths.
        git('read-tree', 'FETCH_HEAD');
        git('rm', '-r', '-f', '--cached', '--ignore-unmatch', '--', ...OBSOLETE_ARCHIVE_DIRS);
        tree = git('write-tree').trim();
      }
      const unchanged = tree === git('rev-parse', 'FETCH_HEAD^{tree}').trim();
      let sha = expectedOid;
      if (!unchanged) {
        // Keep the existing single-commit Pages history. Only replace the exact fetched ref.
        sha = git('commit-tree', tree, '-m', commitMessage).trim();
        if (onBeforePush) await onBeforePush({ attempt, expectedOid });
        const push = spawnSync('git', ['push', '--porcelain', '--force-with-lease=' + pagesRef + ':' + expectedOid,
          url, sha + ':' + pagesRef], opts);
        if (push.status !== 0) {
          const message = (push.stdout || '') + (push.stderr || push.error || '');
          if (attempt === 5 || !/stale info|cannot lock ref/i.test(message)) {
            throw new Error('Publishing gh-pages failed: ' + message);
          }
          log('gh-pages moved; fetching the new tree before retry ' + (attempt + 1));
          await new Promise(resolve => setTimeout(resolve, retryDelayMs * attempt));
          continue;
        }
      }
      if (verifyDir) {
        await mkdir(verifyDir, { recursive: true });
        git('checkout-index', '--all', '--prefix=' + resolve(verifyDir) + sep);
      }
      log((unchanged ? 'Already published ' : 'Published ') + sha + ' (' + mode + ')');
      return { status: unchanged ? 'unchanged' : 'published', sha };
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const names = ['mode', 'release', 'dist', 'staging', 'archive-root', 'domain', 'repo', 'commit-message', 'verify-dir'];
  const { values } = parseArgs({ options: Object.fromEntries(names.map(name => [name, { type: 'string' }])) });
  await publishToGhPages({
    ...values, distDir: values.dist, stagingDir: values.staging, archiveRoot: values['archive-root'],
    commitMessage: values['commit-message'], verifyDir: values['verify-dir'],
  });
}
