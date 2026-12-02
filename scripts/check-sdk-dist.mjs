import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  OBSOLETE_ARCHIVE_DIRS,
  aliases,
  archivePathFor,
  stagingDir as defaultStagingDir,
} from './sdk-paths.mjs';
import {
  assertSafeSegment,
  pathExists,
  readRegularFile,
  verifySha256Manifest,
} from './sdk-integrity.mjs';

async function verifyRemoteArtifact(origin, relPath, localBytes) {
  const normalized = relPath.startsWith('/') ? relPath : '/' + relPath;
  const url = new URL(normalized.slice(1), origin.replace(/\/?$/, '/'));
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
  const type = (response.headers.get('content-type') ?? '').split(';')[0];
  if (response.status !== 200 || !Buffer.from(await response.arrayBuffer()).equals(localBytes)) {
    throw new Error(`Unexpected HTTP status or content for ${url} (${response.status})`);
  }
  if (
    normalized === '/api' &&
    type === 'application/octet-stream' &&
    !response.headers.has('x-content-type-options')
  ) {
    console.log('/api is served as binary data. Use /api.js for strict MIME consumers.');
  } else if (
    (normalized === '/api' || /\.m?js$/.test(normalized)) &&
    !/^(text|application)\/(java|ecma)script$/i.test(type)
  ) {
    throw new Error(`Unexpected script MIME type for ${url}: ${type}`);
  }
}

async function readCheckedArtifact(filePath, origin, remotePath) {
  const bytes = await readRegularFile(filePath);
  if (!bytes.length) throw new Error(`Empty SDK artifact: ${filePath}`);
  if (origin) {
    await verifyRemoteArtifact(origin, remotePath, bytes);
  }
  return bytes;
}

async function smokeTestSdk(classicPath, esmPath) {
  const nonce = `?check=${Date.now()}-${Math.random()}`;
  await import(pathToFileURL(resolve(classicPath)).href + nonce);
  const { default: esm } = await import(pathToFileURL(resolve(esmPath)).href + nonce);
  for (const sdk of [globalThis.DecodeBox, esm]) {
    await sdk.ready;
    if (
      !sdk.getOperation('to-base64') ||
      (await sdk.executeOperation('to-base64', 'Hi')) !== 'SGk='
    ) {
      throw new Error('SDK bundle failed the operation smoke test.');
    }
  }
}

async function verifyRetainedArchives(distDir, origin, log) {
  for (const obsolete of OBSOLETE_ARCHIVE_DIRS) {
    if (await pathExists(join(distDir, obsolete))) {
      throw new Error(`Obsolete SDK archive directory still present: ${obsolete}`);
    }
  }
  const sdkRoot = join(distDir, 'sdk');
  if (!(await pathExists(sdkRoot))) return;

  const seriesEntries = await readdir(sdkRoot, { withFileTypes: true });
  for (const series of seriesEntries) {
    if (!series.isDirectory() || !/^v\d+$/.test(series.name)) continue;
    const seriesDir = join(sdkRoot, series.name);
    const versions = await readdir(seriesDir, { withFileTypes: true });
    for (const ver of versions) {
      if (!ver.isDirectory()) continue;
      assertSafeSegment(ver.name, 'archive directory');
      const relDir = `sdk/${series.name}/${ver.name}`;
      const fullDir = join(distDir, relDir);
      const digests = await verifySha256Manifest(fullDir, {
        requiredFiles: Object.keys(aliases),
        strictExtras: true,
      });
      if (origin) {
        await readCheckedArtifact(join(fullDir, 'SHA256SUMS'), origin, `/${relDir}/SHA256SUMS`);
        for (const file of digests.keys()) {
          await readCheckedArtifact(join(fullDir, file), origin, `/${relDir}/${file}`);
        }
      }
      log(`Official archive /${relDir} verified (${digests.size} artifacts)`);
    }
  }
}

/**
 * Validates either the latest SDK distribution (`distDir` aliases against `stagingDir`, plus
 * any retained official archives in `distDir`) or a specific `--release` archive directory.
 */
export async function checkSdkDist({
  mode = 'latest',
  release,
  distDir = 'dist',
  stagingDir = defaultStagingDir,
  origin,
  log = console.log,
} = {}) {
  if (mode === 'release') {
    const archivePath = archivePathFor(release);
    const archiveRel = archivePath.slice(1);
    const archiveDir = join(distDir, archiveRel);
    const digests = await verifySha256Manifest(archiveDir, {
      requiredFiles: Object.keys(aliases),
      strictExtras: true,
    });
    if (origin) {
      await readCheckedArtifact(join(archiveDir, 'SHA256SUMS'), origin, `${archivePath}/SHA256SUMS`);
      for (const file of digests.keys()) {
        await readCheckedArtifact(join(archiveDir, file), origin, `${archivePath}/${file}`);
      }
    }
    await smokeTestSdk(join(archiveDir, 'decodebox.js'), join(archiveDir, 'decodebox.mjs'));
    log(`Official archive ${archivePath} verified (${digests.size} artifacts)`);
    return;
  }

  await verifySha256Manifest(stagingDir, {
    requiredFiles: Object.keys(aliases),
    strictExtras: true,
  });

  for (const [file, paths] of Object.entries(aliases)) {
    const expected = await readRegularFile(join(stagingDir, file));
    for (const aliasPath of paths) {
      const actual = await readCheckedArtifact(
        join(distDir, aliasPath.slice(1)),
        origin,
        aliasPath,
      );
      if (!actual.equals(expected)) {
        throw new Error(`${aliasPath} differs from staged ${file}`);
      }
    }
    log(`${paths.join(', ')} verified against ${stagingDir}/${file} (${expected.length} bytes each)`);
  }

  await verifyRetainedArchives(distDir, origin, log);
  await smokeTestSdk(join(distDir, 'api.js'), join(distDir, 'sdk/decodebox.mjs'));
}

function parseCliArgs(argv) {
  let mode = 'latest';
  let release;
  let stagingDir = defaultStagingDir;
  const positional = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--release') {
      mode = 'release';
      release = argv[++i];
      if (!release) throw new Error('--release requires a version or tag.');
    } else if (arg === '--staging') {
      stagingDir = argv[++i];
      if (!stagingDir) throw new Error('--staging requires a path.');
    } else {
      positional.push(arg);
    }
  }
  return {
    mode,
    release,
    stagingDir,
    distDir: positional[0] ?? 'dist',
    origin: positional[1],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = parseCliArgs(process.argv.slice(2));
  await checkSdkDist(options);
}
