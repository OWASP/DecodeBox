import { execFileSync, spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  OBSOLETE_ARCHIVE_DIRS,
  aliases,
  archivePathFor,
  stagingDir as defaultStagingDir,
} from './sdk-paths.mjs';
import {
  assertSafeSegment,
  copyRegularDirectory,
  directoriesEqual,
  pathExists,
  readRegularFile,
  verifySha256Manifest,
} from './sdk-integrity.mjs';

const OBSOLETE_SET = new Set(OBSOLETE_ARCHIVE_DIRS);

async function checkLatestBuildInputs(distDir, stagingDir) {
  for (const required of ['index.html', 'decodebox.html']) {
    const bytes = await readRegularFile(join(distDir, required));
    if (!bytes.length) throw new Error(`Missing or empty build artifact: ${required}`);
  }
  await verifySha256Manifest(stagingDir, {
    requiredFiles: Object.keys(aliases),
    strictExtras: true,
  });
  for (const [file, paths] of Object.entries(aliases)) {
    const expected = await readRegularFile(join(stagingDir, file));
    for (const aliasPath of paths) {
      const actual = await readRegularFile(join(distDir, aliasPath.slice(1)));
      if (!actual.equals(expected)) {
        throw new Error(`Latest alias ${aliasPath} differs from staged ${file}`);
      }
    }
  }
  const sdkRoot = join(distDir, 'sdk');
  if (await pathExists(sdkRoot)) {
    const entries = await readdir(sdkRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) throw new Error(`Unsafe symlink in dist/sdk: ${entry.name}`);
      if (entry.isDirectory() && /^v\d+$/.test(entry.name)) {
        const seriesEntries = await readdir(join(sdkRoot, entry.name), { withFileTypes: true });
        for (const sub of seriesEntries) {
          if (sub.isDirectory()) {
            throw new Error(
              `Latest build must not create versioned archive directory sdk/${entry.name}/${sub.name}`,
            );
          }
        }
      }
    }
  }
}

/**
 * Assembles the `gh-pages` tree for an ordinary `main` deployment:
 * website + latest SDK aliases come from `distDir`, existing official archives come from
 * `previousDir` (excluding one-time obsolete `0.3.1`..`0.3.3` directories), and `0.2.0`/`0.3.0`/etc.
 * are preserved byte-for-byte after SHA-256 verification.
 */
export async function assembleLatestPagesTree({
  distDir = 'dist',
  stagingDir = defaultStagingDir,
  previousDir = null,
  publishDir,
  domain = '',
  log = console.log,
}) {
  await checkLatestBuildInputs(distDir, stagingDir);
  await copyRegularDirectory(distDir, publishDir);

  const retained = [];
  const removed = [];
  let resolvedDomain = domain.trim();

  if (previousDir) {
    if (!resolvedDomain && (await pathExists(join(previousDir, 'CNAME')))) {
      resolvedDomain = (await readRegularFile(join(previousDir, 'CNAME'))).toString('utf8').trim();
    }

    const prevSdk = join(previousDir, 'sdk');
    if (await pathExists(prevSdk)) {
      const seriesEntries = await readdir(prevSdk, { withFileTypes: true });
      for (const series of seriesEntries) {
        if (series.isSymbolicLink()) {
          throw new Error(`Refusing symlink in published sdk: ${series.name}`);
        }
        if (!series.isDirectory() || !/^v\d+$/.test(series.name)) continue;

        const seriesDir = join(prevSdk, series.name);
        const releases = await readdir(seriesDir, { withFileTypes: true });
        for (const release of releases) {
          if (release.isSymbolicLink()) {
            throw new Error(`Refusing symlink in published series: ${release.name}`);
          }
          if (!release.isDirectory()) continue;

          assertSafeSegment(release.name, 'archive directory');
          const rel = `sdk/${series.name}/${release.name}`;
          if (OBSOLETE_SET.has(rel)) {
            removed.push(rel);
            log(`Removing obsolete SDK archive directory /${rel}`);
            continue;
          }

          const srcArchive = join(previousDir, rel);
          const dstArchive = join(publishDir, rel);
          await verifySha256Manifest(srcArchive, {
            requiredFiles: Object.keys(aliases),
            strictExtras: true,
          });
          if (await pathExists(dstArchive)) {
            throw new Error(`Latest build unexpectedly contains archive directory /${rel}`);
          }
          await copyRegularDirectory(srcArchive, dstArchive);
          retained.push(rel);
        }
      }
    }
  }

  await writeFile(join(publishDir, '.nojekyll'), '');
  await rm(join(publishDir, 'CNAME'), { force: true });
  if (resolvedDomain) {
    await writeFile(join(publishDir, 'CNAME'), resolvedDomain + '\n');
  }

  return { status: 'ready', retained, removed, domain: resolvedDomain };
}

/**
 * Assembles the `gh-pages` tree for a qualifying milestone archive publication (`PATCH === 0`):
 * preserves the entire live `gh-pages` tree (`previousDir` website, aliases, and older archives)
 * untouched and adds only `sdk/v1/<version>/` from `archiveRoot`.
 */
export async function assembleArchivePagesTree({
  archiveRoot,
  release,
  previousDir = null,
  publishDir,
}) {
  const archivePath = archivePathFor(release);
  const rel = archivePath.slice(1);
  const srcArchive = join(archiveRoot, rel);
  await verifySha256Manifest(srcArchive, {
    requiredFiles: Object.keys(aliases),
    strictExtras: true,
  });

  if (previousDir) {
    const existingArchive = join(previousDir, rel);
    if (await pathExists(existingArchive)) {
      if (await directoriesEqual(srcArchive, existingArchive)) {
        return { status: 'unchanged', archivePath };
      }
      throw new Error(
        `Refusing to overwrite existing official SDK archive ${archivePath} with differing contents.`,
      );
    }
    await copyRegularDirectory(previousDir, publishDir);
  }

  await copyRegularDirectory(srcArchive, join(publishDir, rel));
  await writeFile(join(publishDir, '.nojekyll'), '');
  return { status: 'ready', archivePath };
}

async function createAskPassHelper(tempBase) {
  const helperPath = join(tempBase, process.platform === 'win32' ? 'askpass.cmd' : 'askpass.sh');
  if (process.platform === 'win32') {
    await writeFile(
      helperPath,
      '@echo off\r\nif "%~1"=="" exit /b 1\r\necho %GH_PUBLISH_TOKEN%\r\n',
    );
  } else {
    await writeFile(helperPath, '#!/bin/sh\nprintf "%s\\n" "$GH_PUBLISH_TOKEN"\n');
    await chmod(helperPath, 0o700);
  }
  return helperPath;
}

function buildGitEnv(askPassPath, token) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  if (askPassPath && token) {
    env.GIT_ASKPASS = askPassPath;
    env.GH_PUBLISH_TOKEN = token;
  }
  return env;
}

function getRemoteHeadOid(remoteUrl, gitEnv) {
  const out = execFileSync('git', ['ls-remote', '--heads', remoteUrl, 'refs/heads/gh-pages'], {
    encoding: 'utf8',
    env: gitEnv,
  }).trim();
  if (!out) return '';
  const oid = out.split(/\s+/)[0];
  if (!/^[a-f0-9]{40}$/i.test(oid)) {
    throw new Error(`Unexpected remote gh-pages OID: ${oid}`);
  }
  return oid;
}

function fetchSnapshot({ remoteUrl, expectedOid, extractPaths, targetDir, scratchDir, gitEnv }) {
  const tempRepo = join(scratchDir, 'fetch-repo');
  execFileSync('git', ['init', '--quiet', tempRepo], { env: gitEnv });
  execFileSync('git', ['-C', tempRepo, 'fetch', '--no-tags', '--depth=1', remoteUrl, 'refs/heads/gh-pages'], {
    env: gitEnv,
  });
  const fetchedOid = execFileSync('git', ['-C', tempRepo, 'rev-parse', 'FETCH_HEAD'], {
    encoding: 'utf8',
    env: gitEnv,
  }).trim();
  if (fetchedOid !== expectedOid) {
    throw new Error(`Remote gh-pages moved during fetch (${expectedOid} -> ${fetchedOid})`);
  }

  const pathsToArchive = [];
  if (extractPaths) {
    for (const entry of extractPaths) {
      const exists = spawnSync('git', ['-C', tempRepo, 'cat-file', '-e', `FETCH_HEAD:${entry}`], {
        env: gitEnv,
      });
      if (exists.status === 0) pathsToArchive.push(entry);
    }
  } else {
    const ls = execFileSync('git', ['-C', tempRepo, 'ls-tree', '--name-only', 'FETCH_HEAD'], {
      encoding: 'utf8',
      env: gitEnv,
    })
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
    pathsToArchive.push(...ls);
  }

  if (pathsToArchive.length === 0) return;
  const tarPath = join(scratchDir, 'snapshot.tar');
  execFileSync(
    'git',
    [
      '-C',
      tempRepo,
      '-c',
      'core.autocrlf=false',
      'archive',
      '--format=tar',
      '-o',
      tarPath,
      'FETCH_HEAD',
      '--',
      ...pathsToArchive,
    ],
    { env: gitEnv },
  );
  execFileSync('tar', ['-xf', tarPath, '-C', targetDir], { env: gitEnv });
}

function isCasConflict(stderr) {
  return /stale info|cannot lock ref|failed to push some refs|non-fast-forward|fetch first/i.test(
    stderr,
  );
}

/**
 * Publishes either the latest site+SDK (`mode: 'latest'`) or an immutable milestone SDK archive
 * (`mode: 'archive'`) to `gh-pages` using atomic `--force-with-lease` compare-and-swap + retry.
 */
export async function publishToGhPages({
  mode,
  distDir = 'dist',
  stagingDir = defaultStagingDir,
  archiveRoot = 'dist',
  release,
  domain = '',
  remote,
  repo,
  token = process.env.TOKEN || process.env.GH_TOKEN || '',
  commitMessage = 'Deploy gh-pages',
  maxAttempts = 5,
  retryDelayMs = 2000,
  syncArchivesToDist = true,
  onBeforePush,
  log = console.log,
}) {
  if (mode !== 'latest' && mode !== 'archive') {
    throw new Error(`Unsupported publish mode: ${mode}`);
  }
  const remoteUrl = remote || (repo ? `https://github.com/${repo}.git` : '');
  if (!remoteUrl) {
    throw new Error('Either remote or repo must be specified.');
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const scratch = await mkdtemp(join(tmpdir(), 'decodebox-gh-pages-'));
    try {
      const askPassPath = token ? await createAskPassHelper(scratch) : null;
      const gitEnv = buildGitEnv(askPassPath, token);
      const expectedOid = getRemoteHeadOid(remoteUrl, gitEnv);

      let prevDir = null;
      if (expectedOid) {
        prevDir = join(scratch, 'previous');
        await mkdir(prevDir, { recursive: true });
        fetchSnapshot({
          remoteUrl,
          expectedOid,
          extractPaths: mode === 'latest' ? ['sdk', 'CNAME'] : null,
          targetDir: prevDir,
          scratchDir: join(scratch, 'fetch'),
          gitEnv,
        });
      }

      const publishDir = join(scratch, 'publish');
      await mkdir(publishDir, { recursive: true });

      const assembled =
        mode === 'latest'
          ? await assembleLatestPagesTree({
              distDir,
              stagingDir,
              previousDir: prevDir,
              publishDir,
              domain,
              log,
            })
          : await assembleArchivePagesTree({
              archiveRoot,
              release,
              previousDir: prevDir,
              publishDir,
            });

      if (assembled.status === 'unchanged') {
        log(`Official archive ${assembled.archivePath} already exists identically on gh-pages.`);
        return { status: 'unchanged', sha: expectedOid, ...assembled };
      }

      execFileSync('git', ['init', '--quiet', '--initial-branch=gh-pages'], {
        cwd: publishDir,
        env: gitEnv,
      });
      execFileSync('git', ['config', 'user.name', 'github-actions[bot]'], {
        cwd: publishDir,
        env: gitEnv,
      });
      execFileSync(
        'git',
        ['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'],
        { cwd: publishDir, env: gitEnv },
      );
      execFileSync('git', ['-c', 'core.autocrlf=false', 'add', '--all'], {
        cwd: publishDir,
        env: gitEnv,
      });
      execFileSync('git', ['-c', 'core.autocrlf=false', 'commit', '--quiet', '--message', commitMessage], {
        cwd: publishDir,
        env: gitEnv,
      });
      const publishedSha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
        cwd: publishDir,
        encoding: 'utf8',
        env: gitEnv,
      }).trim();

      if (onBeforePush) {
        await onBeforePush({ attempt, expectedOid, remoteUrl, mode });
      }

      const lease = `refs/heads/gh-pages:${expectedOid}`;
      const push = spawnSync(
        'git',
        ['push', `--force-with-lease=${lease}`, remoteUrl, 'gh-pages:refs/heads/gh-pages'],
        { cwd: publishDir, encoding: 'utf8', env: gitEnv },
      );

      if (push.status === 0) {
        if (mode === 'latest' && syncArchivesToDist) {
          for (const rel of assembled.retained) {
            await rm(join(distDir, rel), { recursive: true, force: true });
            await copyRegularDirectory(join(publishDir, rel), join(distDir, rel));
          }
        }
        log(`Published ${publishedSha} to gh-pages (${mode}).`);
        return { ...assembled, status: 'published', sha: publishedSha, expectedOid };
      }

      const stderr = push.stderr || '';
      if (attempt < maxAttempts && isCasConflict(stderr)) {
        log(
          `Concurrent update to gh-pages detected on attempt ${attempt}/${maxAttempts}; retrying with latest snapshot.`,
        );
        if (retryDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
        }
        continue;
      }
      throw new Error(`git push to gh-pages failed: ${stderr.trim() || `exit ${push.status}`}`);
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
}

function parseCliArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--mode') opts.mode = argv[++i];
    else if (arg === '--dist') opts.distDir = argv[++i];
    else if (arg === '--staging') opts.stagingDir = argv[++i];
    else if (arg === '--archive-root') opts.archiveRoot = argv[++i];
    else if (arg === '--release') opts.release = argv[++i];
    else if (arg === '--domain') opts.domain = argv[++i] ?? '';
    else if (arg === '--remote') opts.remote = argv[++i];
    else if (arg === '--repo') opts.repo = argv[++i];
    else if (arg === '--commit-message') opts.commitMessage = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await publishToGhPages(parseCliArgs(process.argv.slice(2)));
}
