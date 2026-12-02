import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { aliases, archivePathFor, OBSOLETE_ARCHIVE_DIRS, stagingDir as defaultStage } from './sdk-paths.mjs';
import { assertDirectoryPath, assertSafeSegment, collectRegularFiles, verifySha256Manifest, writeVerifiedFiles } from './sdk-integrity.mjs';

const pagesRef = 'refs/heads/gh-pages';

async function stageLatest({ git, cwd, distDir, stagingDir, domain }) {
  const dist = await collectRegularFiles(distDir);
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
  for (const path of dist.keys()) {
    if (/^sdk\/v\d+\/[^/]+\//.test(path)) {
      throw new Error('Latest build contains a versioned archive: ' + path);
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

  // Restore the original tree objects in the index. They retain every blob and file mode.
  const retained = [];
  const removed = [];
  function directories(tree) {
    return git('ls-tree', '-dz', '--name-only', tree).split('\0').filter(Boolean);
  }
  if (directories('FETCH_HEAD').includes('sdk')) {
    for (const series of directories('FETCH_HEAD:sdk').filter(name => /^v\d+$/.test(name))) {
      for (const version of directories('FETCH_HEAD:sdk/' + series)) {
        assertSafeSegment(version, 'archive directory');
        const path = 'sdk/' + series + '/' + version;
        if (OBSOLETE_ARCHIVE_DIRS.includes(path)) {
          removed.push(path);
          continue;
        }
        git('restore', '--source=FETCH_HEAD', '--staged', '--worktree', '--', path);
        await verifySha256Manifest(join(cwd, path));
        retained.push(path);
      }
    }
  }
  return { retained, removed };
}

async function stageArchive({ git, cwd, archiveRoot, release }) {
  const path = archivePathFor(release).slice(1);
  await assertDirectoryPath(archiveRoot, path);
  const { files } = await verifySha256Manifest(join(archiveRoot, path));
  await writeVerifiedFiles(join(cwd, path), files, { exclusive: true });
  git('add', '--force', '--', path);
  const candidate = git('write-tree').trim();
  const archiveTree = git('rev-parse', candidate + ':' + path).trim();
  const existing = git('ls-tree', 'FETCH_HEAD', '--', path);
  if (existing && git('rev-parse', 'FETCH_HEAD:' + path).trim() !== archiveTree) {
    throw new Error('Refusing to overwrite existing official SDK archive /' + path);
  }
  // Start with the entire published index, then graft just the missing archive.
  git('read-tree', 'FETCH_HEAD');
  if (!existing) git('read-tree', '--prefix=' + path + '/', archiveTree);
  return {};
}

export async function publishToGhPages({
  mode, release, distDir = 'dist', stagingDir = defaultStage, archiveRoot = 'dist',
  domain = '', remote, repo, commitMessage = 'Deploy gh-pages', verifyDir,
  retryDelayMs = 2000, onBeforePush, log = console.log,
}) {
  if (!['latest', 'archive'].includes(mode)) throw new Error('Invalid publication mode: ' + mode);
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
      git('config', 'user.name', 'github-actions[bot]');
      git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com');
      git('fetch', '--quiet', '--no-tags', '--depth=1', url, pagesRef);
      const expectedOid = git('rev-parse', 'FETCH_HEAD').trim();
      const result = mode === 'latest'
        ? await stageLatest({ git, cwd, distDir, stagingDir, domain })
        : await stageArchive({ git, cwd, archiveRoot, release });

      // Apply the original static-resource gate to the complete candidate, including archives.
      const cdn = spawnSync('git', ['grep', '--cached', '-IlE', 'https?://(cdn|unpkg|jsdelivr)',
        '--', '*.js', '*.html'], opts);
      if (cdn.status !== 1) {
        throw new Error('Static CDN check failed: ' + (cdn.stdout || cdn.stderr || cdn.error));
      }
      const tree = git('write-tree').trim();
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
      return { status: unchanged ? 'unchanged' : 'published', sha, ...result };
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
