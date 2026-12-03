import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { cp, link, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { build as buildSite } from 'vite';
import {
  aliases,
  archivePathFor,
  isArchiveReleaseVersion,
} from './sdk-paths.mjs';
import { buildSdk } from './build-sdk.mjs';
import { checkSdkDist, verifyPagesBuild } from './check-sdk-dist.mjs';
import {
  collectRegularFiles,
  installArchive,
  readRegularFile,
  verifySha256Manifest,
  writeVerifiedFiles,
} from './sdk-integrity.mjs';
import { publishToGhPages } from './publish-gh-pages.mjs';
import { withDirectory } from './sdk-directories.mjs';

const tempDirs = [];

async function makeTempDir(prefix = 'decodebox-sdk-dist-test-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

function makeFakeBundle(label) {
  return {
    'decodebox.js':
      `globalThis.DecodeBox={ready:Promise.resolve(),buildId:${JSON.stringify(label)},` +
      `getOperation:()=>({id:'to-base64'}),executeOperation:async()=>'SGk='};\n`,
    'decodebox.mjs':
      `export default {ready:Promise.resolve(),buildId:${JSON.stringify(label)},` +
      `getOperation:()=>({id:'to-base64'}),executeOperation:async()=>'SGk='};\n`,
    'decodebox.d.mts': `export declare const buildId = ${JSON.stringify(label)};\n`,
  };
}

async function writeArchiveTree(root, relDir, label) {
  const files = makeFakeBundle(label);
  const targetDir = join(root, relDir);
  await mkdir(targetDir, { recursive: true });
  const sums = [];
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(targetDir, name), content);
    sums.push(`${sha256(content)}  ${name}`);
  }
  await writeFile(join(targetDir, 'SHA256SUMS'), sums.join('\n') + '\n');
  return files;
}

async function writeLatestBuild(distDir, stagingDir, label, siteTag) {
  const files = makeFakeBundle(label);
  await mkdir(stagingDir, { recursive: true });
  await mkdir(distDir, { recursive: true });
  await writeFile(join(distDir, 'index.html'), `<html><body>${siteTag}</body></html>`);
  await writeFile(join(distDir, 'decodebox.html'), `<html><body>standalone-${siteTag}</body></html>`);
  const sums = [];
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(stagingDir, name), content);
    sums.push(`${sha256(content)}  ${name}`);
    for (const aliasPath of aliases[name]) {
      const target = join(distDir, aliasPath.slice(1));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content);
    }
  }
  await writeFile(join(stagingDir, 'SHA256SUMS'), sums.join('\n') + '\n');
  return files;
}

function listBranchFiles(bareRepo) {
  return execFileSync('git', ['--git-dir', bareRepo, 'ls-tree', '-r', '--name-only', 'refs/heads/gh-pages'], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
}

function readBranchFile(bareRepo, filePath) {
  return execFileSync('git', ['--git-dir', bareRepo, 'show', `refs/heads/gh-pages:${filePath}`], {
    encoding: 'utf8',
  });
}

function branchHeadOid(bareRepo) {
  return execFileSync('git', ['--git-dir', bareRepo, 'rev-parse', 'refs/heads/gh-pages'], {
    encoding: 'utf8',
  }).trim();
}

function archiveTrees(bareRepo) {
  return execFileSync('git', ['--git-dir', bareRepo, 'ls-tree', '-d', 'refs/heads/gh-pages:sdk/v1'], {
    encoding: 'utf8',
  });
}

async function createInitialBarePagesRepo(prepareSeed) {
  const base = await makeTempDir('decodebox-pages-remote-');
  const bare = join(base, 'remote.git');
  execFileSync('git', ['init', '--bare', bare]);
  execFileSync('git', ['--git-dir', bare, 'config', 'uploadpack.allowFilter', 'true']);

  const seed = join(base, 'seed');
  await mkdir(seed, { recursive: true });
  await writeFile(join(seed, 'index.html'), '<html><body>initial-site</body></html>');
  await writeFile(join(seed, 'decodebox.html'), '<html><body>initial-standalone</body></html>');
  await writeFile(join(seed, 'CNAME'), 'decodebox.owasp.org\n');
  await writeFile(join(seed, '.nojekyll'), '');

  // Pre-policy archives: keep 0.2.0 and 0.3.0; remove 0.3.1, 0.3.2, 0.3.3.
  const a020 = await writeArchiveTree(seed, 'sdk/v1/0.2.0', 'archive-0.2.0');
  const a030 = await writeArchiveTree(seed, 'sdk/v1/0.3.0', 'archive-0.3.0');
  await writeArchiveTree(seed, 'sdk/v1/0.3.1', 'obsolete-0.3.1');
  await writeArchiveTree(seed, 'sdk/v1/0.3.2', 'obsolete-0.3.2');
  const a033 = await writeArchiveTree(seed, 'sdk/v1/0.3.3', 'obsolete-0.3.3');
  for (const [name, paths] of Object.entries(aliases)) {
    for (const aliasPath of paths) {
      const target = join(seed, aliasPath.slice(1));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, a033[name]);
    }
  }

  if (prepareSeed) await prepareSeed(seed);
  execFileSync('git', ['init', '--quiet', '--initial-branch=gh-pages'], { cwd: seed });
  execFileSync('git', ['config', 'user.name', 'seed'], { cwd: seed });
  execFileSync('git', ['config', 'user.email', 'seed@example.com'], { cwd: seed });
  execFileSync('git', ['-c', 'core.autocrlf=false', 'add', '--all'], { cwd: seed });
  execFileSync('git', ['-c', 'core.autocrlf=false', 'commit', '--quiet', '-m', 'Initial gh-pages'], {
    cwd: seed,
  });
  execFileSync('git', ['push', '--quiet', bare, 'gh-pages:refs/heads/gh-pages'], { cwd: seed });

  return { bare, a020, a030 };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('PATCH=0 milestone archive policy', () => {
  it('qualifies only stable versions with PATCH === 0', () => {
    for (const yes of ['0.2.0', '0.3.0', '0.4.0', 'v0.4.0', '0.5.0', '1.0.0', 'v1.1.0']) {
      expect(isArchiveReleaseVersion(yes)).toBe(true);
      expect(archivePathFor(yes)).toBe(`/sdk/v1/${yes.replace(/^v/, '')}`);
    }
    for (const no of ['0.3.1', '0.3.2', '0.3.3', '0.3.4', '0.3.5', '0.4.1', 'v0.4.2', 'v0.4.0-rc.1', 'v0.4.0+build', '01.2.0', 'v1.02.0', 'main', '']) {
      expect(isArchiveReleaseVersion(no)).toBe(false);
      expect(() => archivePathFor(no)).toThrow();
    }
  });
});

describe('two-channel SDK deployment, cleanup, and archive lifecycle', () => {
  it('requires the deployed entry and lazy chunks to match the local build even when the index matches', async () => {
    const dist = await makeTempDir('decodebox-pages-assets-');
    const entry = 'assets/index-abCD_12.js';
    const chunk = 'assets/engine-XY98.js';
    const assets = new Map([
      ['index.html', `<script type="module" src="./${entry}"></script>`],
      ['decodebox.html', '<title>Standalone</title>'],
      [entry, 'import("./engine-XY98.js");'], [chunk, 'export const ready = true;'],
    ]);
    await mkdir(join(dist, 'assets'));
    for (const [file, body] of assets) await writeFile(join(dist, file), body);
    const server = createServer((request, response) => {
      const file = request.url.slice('/project/'.length) || 'index.html';
      response.writeHead(assets.has(file) ? 200 : 404, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html' });
      response.end(assets.get(file));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const base = `http://127.0.0.1:${server.address().port}/project/`;
      await verifyPagesBuild(dist, base);
      for (const file of [entry, chunk]) {
        const built = assets.get(file);
        assets.set(file, 'stale bytes');
        await expect(verifyPagesBuild(dist, base)).rejects.toThrow(file);
        assets.delete(file);
        await expect(verifyPagesBuild(dist, base)).rejects.toThrow('404');
        assets.set(file, built);
      }
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });

  it('deploys successive latest fixes while preserving every archived Git tree', async () => {
    const { bare, a020, a030 } = await createInitialBarePagesRepo();
    const before = archiveTrees(bare);
    const work = await makeTempDir('decodebox-scenarios-ab-');

    // Bugfix 1
    const dist1 = join(work, 'dist1');
    const stage1 = join(work, 'stage1');
    const fix1 = await writeLatestBuild(dist1, stage1, 'fix1-sha', 'site-fix1');
    await checkSdkDist({ mode: 'latest', distDir: dist1, stagingDir: stage1 });

    const res1 = await publishToGhPages({
      mode: 'latest',
      distDir: dist1,
      stagingDir: stage1,
      remote: bare,
      commitMessage: 'Deploy fix1',
      retryDelayMs: 0,
    });
    expect(res1.status).toBe('published');
    const same = await publishToGhPages({ mode: 'latest', distDir: dist1, stagingDir: stage1, remote: bare });
    expect(same.status).toBe('unchanged');
    expect(same.sha).toBe(res1.sha);
    expect(archiveTrees(bare)).toBe(before);
    expect(readBranchFile(bare, 'api')).toBe(fix1['decodebox.js']);
    expect(readBranchFile(bare, 'api.js')).toBe(fix1['decodebox.js']);
    expect(readBranchFile(bare, 'sdk/decodebox.mjs')).toBe(fix1['decodebox.mjs']);
    expect(readBranchFile(bare, 'sdk/v1/0.2.0/decodebox.js')).toBe(a020['decodebox.js']);
    expect(readBranchFile(bare, 'sdk/v1/0.3.0/decodebox.js')).toBe(a030['decodebox.js']);
    expect(readBranchFile(bare, 'CNAME')).toBe('decodebox.owasp.org\n');
    await checkSdkDist({ mode: 'latest', distDir: dist1, stagingDir: stage1 });

    // Bugfix 2 updates the aliases again without changing an archive tree ID.
    const dist2 = join(work, 'dist2');
    const stage2 = join(work, 'stage2');
    const fix2 = await writeLatestBuild(dist2, stage2, 'fix2-sha', 'site-fix2');
    const res2 = await publishToGhPages({
      mode: 'latest',
      distDir: dist2,
      stagingDir: stage2,
      remote: bare,
      commitMessage: 'Deploy fix2',
      retryDelayMs: 0,
    });
    expect(res2.status).toBe('published');
    expect(archiveTrees(bare)).toBe(before);
    expect(readBranchFile(bare, 'api')).toBe(fix2['decodebox.js']);
    expect(readBranchFile(bare, 'api.js')).toBe(fix2['decodebox.js']);
    expect(readBranchFile(bare, 'index.html')).toContain('site-fix2');
    expect(readBranchFile(bare, 'sdk/v1/0.2.0/decodebox.js')).toBe(a020['decodebox.js']);
    expect(readBranchFile(bare, 'sdk/v1/0.3.0/decodebox.js')).toBe(a030['decodebox.js']);
  });

  it.each([['0.2.0', '0.3.0'], ['0.3.0', '0.2.0']])(
    'publishes and verifies latest with %s missing and %s corrupted', async (missing, broken) => {
      const { bare } = await createInitialBarePagesRepo(async seed => {
        await rm(join(seed, 'sdk/v1', missing), { recursive: true });
        await writeFile(join(seed, 'sdk/v1', broken, 'decodebox.js'), '// https://cdn.invalid/stale');
        await writeFile(join(seed, 'sdk/v1', broken, 'SHA256SUMS'), 'wrong historical checksum\n');
      });
      const before = archiveTrees(bare);
      const work = await makeTempDir();
      const distDir = join(work, 'dist');
      const stagingDir = join(work, 'stage');
      const verifyDir = join(work, 'published');
      const files = await writeLatestBuild(distDir, stagingDir, 'new-sdk', 'new-site');
      // Stale output left by a previous local archive build must also stay out of Latest.
      await mkdir(join(distDir, 'sdk/v1', missing));
      await writeFile(join(distDir, 'sdk/v1', missing, 'SHA256SUMS'), 'invalid\n');
      await checkSdkDist({ distDir, stagingDir });
      await publishToGhPages({ mode: 'latest', remote: bare, distDir, stagingDir, verifyDir });
      expect(archiveTrees(bare)).toBe(before);
      for (const version of [missing, broken]) {
        await expect(readFile(join(verifyDir, 'sdk/v1', version, 'SHA256SUMS'))).rejects.toMatchObject({ code: 'ENOENT' });
      }

      const served = new Map(Object.entries(aliases).flatMap(([name, paths]) => paths.map(path => [path, files[name]])));
      const requests = [];
      const server = createServer((request, response) => {
        requests.push(request.url);
        response.writeHead(served.has(request.url) ? 200 : 503, { 'Content-Type': 'text/javascript' });
        response.end(served.get(request.url));
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      try {
        await checkSdkDist({ distDir: verifyDir, stagingDir, origin: 'http://127.0.0.1:' + server.address().port });
        expect(requests.sort()).toEqual([...served.keys()].sort());
      } finally {
        await new Promise(resolve => server.close(resolve));
      }
    });

  it('retires exactly the three obsolete archives only on explicit request and is safe to repeat', async () => {
    const { bare } = await createInitialBarePagesRepo(async seed => {
      await writeArchiveTree(seed, 'sdk/v1/0.3.10', 'similar-name');
    });
    const entries = () => execFileSync('git', ['--git-dir', bare, 'ls-tree', '-r', 'refs/heads/gh-pages'], {
      encoding: 'utf8',
    }).trimEnd().split('\n');
    const before = entries();
    const expected = before.filter(line => !/\tsdk\/v1\/0\.3\.[123]\//.test(line));
    const trees = archiveTrees(bare).split('\n').filter(line => !/\t0\.3\.[123]$/.test(line)).join('\n');
    expect(before.length).toBeGreaterThan(expected.length);
    const options = { mode: 'retire-obsolete', remote: bare };
    const first = await publishToGhPages(options);
    expect(first.status).toBe('published');
    expect(entries()).toEqual(expected);
    expect(archiveTrees(bare)).toBe(trees);
    expect(await publishToGhPages(options)).toEqual({ status: 'unchanged', sha: first.sha });
  });

  it('Scenarios C, D, E & G: blocks patch archive publication, publishes v0.4.0 archive without touching latest aliases, preserves immutability', async () => {
    const { bare, a020, a030 } = await createInitialBarePagesRepo();
    const work = await makeTempDir('decodebox-scenarios-cde-');

    const distLatest = join(work, 'dist-latest');
    const stageLatest = join(work, 'stage-latest');
    const latestFiles = await writeLatestBuild(distLatest, stageLatest, 'main-newer-than-040', 'site-latest');
    await publishToGhPages({
      mode: 'latest',
      distDir: distLatest,
      stagingDir: stageLatest,
      remote: bare,
      commitMessage: 'Deploy latest main',
      retryDelayMs: 0,
    });

    // Scenario D: Patch release v0.3.4 cannot publish an archive
    const patchArchiveRoot = join(work, 'patch-archive');
    await writeArchiveTree(patchArchiveRoot, 'sdk/v1/0.3.4', 'patch-0.3.4');
    await expect(
      publishToGhPages({
        mode: 'archive',
        archiveRoot: patchArchiveRoot,
        release: 'v0.3.4',
        remote: bare,
        commitMessage: 'Should not publish',
        retryDelayMs: 0,
      }),
    ).rejects.toThrow(/PATCH === 0/i);
    expect(listBranchFiles(bare)).not.toContain('sdk/v1/0.3.4/decodebox.js');

    // Scenario E: Milestone release v0.4.0 publishes /sdk/v1/0.4.0/ without touching /api, /api.js, or site
    const milestoneRoot = join(work, 'milestone-040');
    const a040 = await writeArchiveTree(milestoneRoot, 'sdk/v1/0.4.0', 'tag-v0.4.0');
    await checkSdkDist({ mode: 'release', release: 'v0.4.0', distDir: milestoneRoot });

    const pub040 = await publishToGhPages({
      mode: 'archive',
      archiveRoot: milestoneRoot,
      release: 'v0.4.0',
      remote: bare,
      commitMessage: 'Publish SDK archive v0.4.0',
      retryDelayMs: 0,
    });
    expect(pub040.status).toBe('published');
    expect(readBranchFile(bare, 'sdk/v1/0.4.0/decodebox.js')).toBe(a040['decodebox.js']);
    expect(readBranchFile(bare, 'sdk/v1/0.2.0/decodebox.js')).toBe(a020['decodebox.js']);
    expect(readBranchFile(bare, 'sdk/v1/0.3.0/decodebox.js')).toBe(a030['decodebox.js']);
    expect(readBranchFile(bare, 'api')).toBe(latestFiles['decodebox.js']);
    expect(readBranchFile(bare, 'api.js')).toBe(latestFiles['decodebox.js']);
    expect(readBranchFile(bare, 'index.html')).toContain('site-latest');

    // Idempotent retry on identical v0.4.0 archive does not create a redundant commit
    const oidBeforeRetry = branchHeadOid(bare);
    const retry040 = await publishToGhPages({
      mode: 'archive',
      archiveRoot: milestoneRoot,
      release: 'v0.4.0',
      remote: bare,
      commitMessage: 'Retry v0.4.0',
      retryDelayMs: 0,
    });
    expect(retry040.status).toBe('unchanged');
    expect(branchHeadOid(bare)).toBe(oidBeforeRetry);

    // Scenario G: Re-publishing an existing archive with different content fails closed
    const tamperedRoot = join(work, 'tampered-040');
    await writeArchiveTree(tamperedRoot, 'sdk/v1/0.4.0', 'tampered-v0.4.0');
    await expect(
      publishToGhPages({
        mode: 'archive',
        archiveRoot: tamperedRoot,
        release: 'v0.4.0',
        remote: bare,
        commitMessage: 'Tamper v0.4.0',
        retryDelayMs: 0,
      }),
    ).rejects.toThrow(/refusing to overwrite/i);
    expect(readBranchFile(bare, 'sdk/v1/0.4.0/decodebox.js')).toBe(a040['decodebox.js']);
  });

  it('Scenario F: blocks deployment when staging checksums, aliases, or site artifacts are broken', async () => {
    const { bare } = await createInitialBarePagesRepo();
    const oidBefore = branchHeadOid(bare);
    const work = await makeTempDir('decodebox-scenario-f-');
    const distDir = join(work, 'dist');
    const stageDir = join(work, 'stage');
    await writeLatestBuild(distDir, stageDir, 'broken', 'site');

    // Corrupt /api.js mismatching staging
    await writeFile(join(distDir, 'api.js'), 'corrupted');
    await expect(
      checkSdkDist({ mode: 'latest', distDir, stagingDir: stageDir }),
    ).rejects.toThrow(/differs from staged/i);
    await expect(
      publishToGhPages({
        mode: 'latest',
        distDir,
        stagingDir: stageDir,
        remote: bare,
        commitMessage: 'Should block',
        retryDelayMs: 0,
      }),
    ).rejects.toThrow(/differs from staged/i);
    expect(branchHeadOid(bare)).toBe(oidBefore);
  });

  it('Phase 7 CAS concurrency: preserves updates when latest deployment and archive publication race', async () => {
    const { bare, a020, a030 } = await createInitialBarePagesRepo();
    const work = await makeTempDir('decodebox-cas-race-');

    // Start from a successful Latest deployment.
    const distInit = join(work, 'dist-init');
    const stageInit = join(work, 'stage-init');
    await writeLatestBuild(distInit, stageInit, 'init', 'site-init');
    await publishToGhPages({
      mode: 'latest',
      distDir: distInit,
      stagingDir: stageInit,
      remote: bare,
      commitMessage: 'Initial latest',
      retryDelayMs: 0,
    });

    // Race 1: latest deployment runs while v0.4.0 archive lands right before latest pushes
    const distNext = join(work, 'dist-next');
    const stageNext = join(work, 'stage-next');
    const nextLatest = await writeLatestBuild(distNext, stageNext, 'latest-after-race', 'site-raced');
    const archive040Root = join(work, 'archive-040');
    const a040 = await writeArchiveTree(archive040Root, 'sdk/v1/0.4.0', 'tag-v0.4.0');

    let injected040 = false;
    const race1 = await publishToGhPages({
      mode: 'latest',
      distDir: distNext,
      stagingDir: stageNext,
      remote: bare,
      commitMessage: 'Latest with CAS retry',
      retryDelayMs: 0,
      onBeforePush: async ({ attempt }) => {
        if (attempt === 1 && !injected040) {
          injected040 = true;
          await publishToGhPages({
            mode: 'archive',
            archiveRoot: archive040Root,
            release: 'v0.4.0',
            remote: bare,
            commitMessage: 'Concurrent v0.4.0',
            retryDelayMs: 0,
          });
        }
      },
    });
    expect(race1.status).toBe('published');
    expect(readBranchFile(bare, 'sdk/v1/0.4.0/decodebox.js')).toBe(a040['decodebox.js']);
    expect(readBranchFile(bare, 'api.js')).toBe(nextLatest['decodebox.js']);
    expect(readBranchFile(bare, 'index.html')).toContain('site-raced');

    // Race 2: v0.5.0 archive runs while a newer latest deployment lands right before archive pushes
    const distAfter = join(work, 'dist-after');
    const stageAfter = join(work, 'stage-after');
    const afterFiles = await writeLatestBuild(distAfter, stageAfter, 'latest-concurrent', 'site-concurrent');
    const archive050Root = join(work, 'archive-050');
    const a050 = await writeArchiveTree(archive050Root, 'sdk/v1/0.5.0', 'tag-v0.5.0');

    let injectedLatest = false;
    const race2 = await publishToGhPages({
      mode: 'archive',
      archiveRoot: archive050Root,
      release: 'v0.5.0',
      remote: bare,
      commitMessage: 'Archive v0.5.0 with CAS retry',
      retryDelayMs: 0,
      onBeforePush: async ({ attempt }) => {
        if (attempt === 1 && !injectedLatest) {
          injectedLatest = true;
          await publishToGhPages({
            mode: 'latest',
            distDir: distAfter,
            stagingDir: stageAfter,
            remote: bare,
            commitMessage: 'Concurrent latest',
            retryDelayMs: 0,
          });
          // The primary product is already available while the archive is still pending.
          expect(readBranchFile(bare, 'api')).toBe(afterFiles['decodebox.js']);
          expect(listBranchFiles(bare)).not.toContain('sdk/v1/0.5.0/decodebox.js');
        }
      },
    });
    expect(race2.status).toBe('published');
    expect(readBranchFile(bare, 'sdk/v1/0.5.0/decodebox.js')).toBe(a050['decodebox.js']);
    expect(readBranchFile(bare, 'sdk/v1/0.4.0/decodebox.js')).toBe(a040['decodebox.js']);
    expect(readBranchFile(bare, 'sdk/v1/0.3.0/decodebox.js')).toBe(a030['decodebox.js']);
    expect(readBranchFile(bare, 'sdk/v1/0.2.0/decodebox.js')).toBe(a020['decodebox.js']);
    expect(readBranchFile(bare, 'api.js')).toBe(afterFiles['decodebox.js']);
    expect(readBranchFile(bare, 'index.html')).toContain('site-concurrent');
  });

  it('publishes the latest website and SDK after an archive integrity failure', async () => {
    const { bare } = await createInitialBarePagesRepo();
    const before = branchHeadOid(bare);
    const root = await makeTempDir();
    await writeArchiveTree(root, 'sdk/v1/0.4.0', 'release');
    await writeFile(join(root, 'sdk/v1/0.4.0/decodebox.js'), 'bad bytes');
    await expect(publishToGhPages({ mode: 'archive', archiveRoot: root, release: 'v0.4.0', remote: bare }))
      .rejects.toThrow(/checksum/i);
    expect(branchHeadOid(bare)).toBe(before);
    const distDir = join(root, 'dist');
    const stagingDir = join(root, 'stage');
    const files = await writeLatestBuild(distDir, stagingDir, 'current', 'current-site');
    await publishToGhPages({ mode: 'latest', remote: bare, distDir, stagingDir });
    expect(readBranchFile(bare, 'api.js')).toBe(files['decodebox.js']);
    expect(readBranchFile(bare, 'index.html')).toContain('current-site');
    expect(listBranchFiles(bare)).not.toContain('sdk/v1/0.4.0/decodebox.js');
  });

  it('cleans stale website assets without deleting local SDK archives', async () => {
    const root = await makeTempDir();
    const dist = join(root, 'dist');
    await writeArchiveTree(dist, 'sdk/v1/0.2.0', 'old');
    const archive = join(dist, 'sdk/v1/0.2.0');
    const before = await collectRegularFiles(archive);
    await mkdir(join(dist, 'assets'));
    await writeFile(join(dist, 'assets/stale.js'), 'stale');
    await writeFile(join(root, 'index.html'), '<html><head></head><body>current</body></html>');
    await buildSite({ root, configFile: resolve('vite.config.ts'), publicDir: false, logLevel: 'silent' });
    expect(await readFile(join(dist, 'index.html'), 'utf8')).toContain('current');
    await expect(readFile(join(dist, 'assets/stale.js'))).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await collectRegularFiles(archive)).toEqual(before);
  });

  it('builds latest aliases from staging and rejects patch archives', async () => {
    const work = await makeTempDir('decodebox-real-build-sdk-');
    const stagingDir = join(work, 'staging');
    const distDir = join(work, 'dist');
    const outDir = join(work, 'release-out');

    const old = await writeArchiveTree(distDir, 'sdk/v1/0.2.0', 'old');
    const archived = join(distDir, 'sdk/v1/0.2.0/decodebox.js');
    await link(archived, join(distDir, 'api.js'));
    const latestRes = await buildSdk({ mode: 'latest', stagingDir, distDir });
    expect(latestRes.mode).toBe('latest');
    expect(await readFile(archived, 'utf8')).toBe(old['decodebox.js']);
    await checkSdkDist({ mode: 'latest', distDir, stagingDir });
    await expect(readFile(join(distDir, 'sdk/v1/0.3.3/decodebox.js'))).rejects.toThrow();

    await expect(buildSdk({ mode: 'release', release: 'v0.3.4', outDir })).rejects.toThrow(/PATCH === 0/);
  }, 60000);

  it('builds a clean milestone checkout, rejects later commits and preserves the first archive', async () => {
    const work = await makeTempDir('decodebox-tagged-build-');
    const checkout = join(work, 'checkout');
    await mkdir(checkout);
    for (const name of ['src', 'scripts', 'tsconfig.json', 'LICENSE', 'NOTICE', '.gitignore']) {
      await cp(name, join(checkout, name), { recursive: true });
    }
    const pkg = JSON.parse(await readFile('package.json', 'utf8'));
    await writeFile(join(checkout, 'package.json'), JSON.stringify({ ...pkg, version: '0.4.0' }));
    await symlink(resolve('node_modules'), join(checkout, 'node_modules'), 'junction');
    const git = (...args) => execFileSync('git', args, { cwd: checkout, encoding: 'utf8' }).trim();
    git('init', '--quiet');
    git('config', 'core.autocrlf', 'false');
    git('config', 'user.name', 'test');
    git('config', 'user.email', 'test@example.com');
    git('add', '.');
    git('commit', '--quiet', '-m', 'Milestone fixture');
    const tagged = git('rev-parse', 'HEAD');

    // Model only the future tag lookup. All source, commits, working-tree checks,
    // bundling and distribution checks are real. No tag or release is created.
    const mockTag = join(work, 'tag-lookup.cjs');
    await writeFile(mockTag, [
      "const cp = require('node:child_process');",
      "const git = cp.execFileSync;",
      "cp.execFileSync = (cmd, args, opts) => cmd === 'git' &&",
      "  JSON.stringify(args) === JSON.stringify(['rev-parse', '--verify', 'refs/tags/v0.4.0^{commit}'])",
      "  ? process.env.TEST_MILESTONE_SHA : git(cmd, args, opts);",
      "require('node:module').syncBuiltinESMExports();",
    ].join('\n'));
    const build = (tag = 'v0.4.0') => execFileSync(process.execPath, [
      '--require', mockTag, 'scripts/build-sdk.mjs', '--release', tag,
    ], { cwd: checkout, encoding: 'utf8', env: { ...process.env, TEST_MILESTONE_SHA: tagged },
      stdio: ['ignore', 'pipe', 'pipe'] });
    expect(() => build('v0.5.0')).toThrow(/does not match package\.json version/);
    build();
    const distDir = join(checkout, 'dist');
    await checkSdkDist({ mode: 'release', release: 'v0.4.0', distDir });
    expect(globalThis.DecodeBox.engineVersion).toBe('0.4.0');
    expect(globalThis.DecodeBox.buildId).toBe(tagged.slice(0, 12));
    await expect(readFile(join(distDir, 'api.js'))).rejects.toThrow();
    build(); // Identical build is idempotent.
    const bundle = join(distDir, 'sdk/v1/0.4.0/decodebox.js');
    await writeFile(bundle, 'existing bytes');
    expect(() => build()).toThrow(/Refusing to overwrite/);
    expect(await readFile(bundle, 'utf8')).toBe('existing bytes');
    await writeFile(join(checkout, 'NOTICE'), 'changed');
    expect(() => build()).toThrow(/clean tag checkout/);
    git('commit', '-qam', 'Later fix with the same package version');
    expect(() => build()).toThrow(/exact release tag/);

    // A real bundler failure in a fresh latest build leaves no publishable site.
    await writeFile(join(checkout, 'src/sdk/index.ts'), 'export const invalid = ;');
    expect(() => execFileSync(process.execPath, ['scripts/build-sdk.mjs'], {
      cwd: checkout, stdio: 'pipe',
    })).toThrow();
    await expect(readFile(join(distDir, 'api.js'))).rejects.toThrow();
  }, 60000);
});

describe('filesystem integrity and TOCTOU defenses (sdk-integrity)', () => {
  it('pins a directory throughout use and refuses a replacement before returning', async () => {
    const root = await makeTempDir();
    const current = join(root, 'artifacts');
    await mkdir(current);
    await writeFile(join(current, 'id'), 'original');
    const use = withDirectory(current, async pinned => {
      if (process.platform === 'win32') {
        await expect(rename(current, join(root, 'prior'))).rejects.toThrow();
      } else {
        await rename(current, join(root, 'prior'));
        await mkdir(current);
        await writeFile(join(current, 'id'), 'replacement');
      }
      expect(await readFile(join(pinned, 'id'), 'utf8')).toBe('original');
    });
    if (process.platform === 'win32') await use;
    else await expect(use).rejects.toThrow(/replaced directory/i);
  });

  it('rejects linked parent directories for individual reads and verified writes', async () => {
    const root = await makeTempDir();
    const original = join(root, 'original');
    await mkdir(original);
    await writeFile(join(original, 'id'), 'original');
    await symlink(original, join(root, 'linked'), 'junction');
    await expect(readRegularFile(join(root, 'linked/id'))).rejects.toThrow(/refusing link/i);
    await expect(writeVerifiedFiles(root, new Map([['linked/id', Buffer.from('new')]])))
      .rejects.toThrow(/refusing link/i);
    await expect(writeVerifiedFiles(root, new Map([['../id', Buffer.alloc(1)]]))).rejects.toThrow(/unsafe/i);
    expect(await readFile(join(original, 'id'), 'utf8')).toBe('original');
  });

  it('accepts concurrent identical archive installs and refuses different bytes', async () => {
    const root = await makeTempDir();
    const destination = join(root, 'sdk/v1/0.4.0');
    await writeArchiveTree(root, 'candidate', 'release');
    const { files } = await verifySha256Manifest(join(root, 'candidate'));
    const results = await Promise.all([installArchive(destination, files), installArchive(destination, files)]);
    expect(results.sort()).toEqual([false, true]);
    const changed = new Map(files).set('decodebox.js', Buffer.from('different'));
    await expect(installArchive(destination, changed)).rejects.toThrow(/refusing to overwrite/i);
    expect((await verifySha256Manifest(destination)).files).toEqual(files);
  });

  it('rejects non-regular files (directories) in readRegularFile', async () => {
    const dir = await makeTempDir('decodebox-nonregular-');
    await expect(readRegularFile(dir)).rejects.toThrow(/expected regular file/i);
  });

  it('rejects symbolic links and junctions during file and directory collection', async () => {
    const dir = await makeTempDir('decodebox-symlink-');
    const outsideDir = join(dir, 'outside');
    const treeDir = join(dir, 'tree');
    await mkdir(outsideDir, { recursive: true });
    await mkdir(treeDir, { recursive: true });
    const secretFile = join(outsideDir, 'secret.txt');
    await writeFile(secretFile, 'secret');

    const dirLink = join(treeDir, 'linked-dir');
    await symlink(outsideDir, dirLink, 'junction');
    await expect(collectRegularFiles(treeDir)).rejects.toThrow(/symbolic link/i);
    await expect(readRegularFile(dirLink)).rejects.toThrow(
      /symbolic link|ELOOP|expected regular file/i,
    );

    // Also verify file-level symlinks when permitted by the host OS/privileges
    const fileLink = join(dir, 'file-link.txt');
    let createdFileLink = false;
    try {
      await symlink(secretFile, fileLink);
      createdFileLink = true;
    } catch (error) {
      if (error?.code !== 'EPERM') throw error;
    }
    if (createdFileLink) {
      await expect(readRegularFile(fileLink)).rejects.toThrow(/symbolic link|ELOOP/i);
    }
  });

  it('requires real directories from the publication root to a release manifest', async () => {
    const root = await makeTempDir('decodebox-archive-path-');
    const dist = join(root, 'dist');
    await mkdir(dist);
    await writeArchiveTree(root, 'store/v1/0.4.0', 'milestone');
    await symlink(join(root, 'store'), join(dist, 'sdk'), 'junction');
    await expect(checkSdkDist({ mode: 'release', release: 'v0.4.0', distDir: dist }))
      .rejects.toThrow(/refusing link/i);
    const { bare } = await createInitialBarePagesRepo();
    const before = branchHeadOid(bare);
    await expect(publishToGhPages({ mode: 'archive', release: 'v0.4.0', archiveRoot: dist, remote: bare }))
      .rejects.toThrow(/refusing link/i);
    expect(branchHeadOid(bare)).toBe(before);
  });

  it('handles concurrent file replacement without torn reads or stale-handle mismatches', async () => {
    const dir = await makeTempDir('decodebox-toctou-race-');
    const target = join(dir, 'artifact.bin');
    const alt = join(dir, 'alt.bin');
    const payloadA = Buffer.alloc(4096, 0x41);
    const payloadB = Buffer.alloc(4096, 0x42);
    await writeFile(target, payloadA);

    let stop = false;
    const mutator = (async () => {
      for (let i = 0; i < 60 && !stop; i++) {
        await writeFile(alt, i % 2 === 0 ? payloadB : payloadA);
        try {
          await rename(alt, target);
        } catch (error) {
          if (error?.code !== 'EPERM' && error?.code !== 'EACCES' && error?.code !== 'EBUSY') {
            throw error;
          }
        }
      }
    })();

    try {
      for (let i = 0; i < 40; i++) {
        try {
          const bytes = await readRegularFile(target);
          expect(bytes.equals(payloadA) || bytes.equals(payloadB)).toBe(true);
        } catch (error) {
          // Windows replacement detection or transient rename lock must fail closed, never return partial data
          expect(
            /replaced file|EPERM|EACCES|EBUSY|ENOENT/i.test(error?.message || error?.code || ''),
          ).toBe(true);
        }
      }
    } finally {
      stop = true;
      await mutator;
    }
  });

  it('writes the verified bytes even if a source file changes after validation', async () => {
    const dir = await makeTempDir('decodebox-verified-copy-');
    const srcDir = join(dir, 'src');
    const destFromManifest = join(dir, 'dest-manifest');

    const binaryBytes = Buffer.from([0xef, 0xbb, 0xbf, 0x00, 0x01, 0xfe, 0xff]);
    await mkdir(srcDir, { recursive: true });
    await writeFile(join(srcDir, 'decodebox.js'), binaryBytes);
    await writeFile(join(srcDir, 'decodebox.mjs'), 'export default 1;\n');
    await writeFile(join(srcDir, 'decodebox.d.mts'), 'export {};\n');
    const sums = [
      `${sha256(binaryBytes)}  decodebox.js`,
      `${sha256('export default 1;\n')}  decodebox.mjs`,
      `${sha256('export {};\n')}  decodebox.d.mts`,
    ].join('\n') + '\n';
    await writeFile(join(srcDir, 'SHA256SUMS'), sums);

    // Verify manifest once, then tamper source on disk before writing verified buffers:
    // destination must receive the exact validated buffers, not the post-validation tamper.
    const { digests, files } = await verifySha256Manifest(srcDir);
    expect(digests.get('decodebox.js')).toBe(sha256(binaryBytes));
    await writeFile(join(srcDir, 'decodebox.js'), 'POST_VALIDATION_TAMPER');

    await writeVerifiedFiles(destFromManifest, files, { exclusive: true });
    expect(await readFile(join(destFromManifest, 'decodebox.js'))).toEqual(binaryBytes);
    await expect(
      writeVerifiedFiles(destFromManifest, files, { exclusive: true }),
    ).rejects.toThrow(/EEXIST/);
  });

  it('rejects tampered artifacts, invalid manifest formatting, and unverified extras in verifySha256Manifest', async () => {
    const dir = await makeTempDir('decodebox-manifest-');
    await writeArchiveTree(dir, 'good', 'ok');
    await verifySha256Manifest(join(dir, 'good'));

    const manifest = join(dir, 'good/SHA256SUMS');
    const original = await readFile(manifest, 'utf8');
    await writeFile(manifest, original.trimEnd().split('\n').reverse().join('\n') + '\n');
    await expect(verifySha256Manifest(join(dir, 'good'))).rejects.toThrow(/invalid manifest/i);

    await writeArchiveTree(dir, 'extra', 'ok');
    await writeFile(join(dir, 'extra/sneaky.txt'), 'extra');
    await expect(
      verifySha256Manifest(join(dir, 'extra')),
    ).rejects.toThrow(/unverified file/i);

    await writeArchiveTree(dir, 'badhash', 'ok');
    await writeFile(join(dir, 'badhash/decodebox.js'), 'tampered');
    await expect(
      verifySha256Manifest(join(dir, 'badhash')),
    ).rejects.toThrow(/checksum mismatch/i);
  });
});
