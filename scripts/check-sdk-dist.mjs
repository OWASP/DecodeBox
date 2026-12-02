import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  OBSOLETE_ARCHIVE_DIRS,
  aliases,
  archivePathFor,
  stagingDir as defaultStagingDir,
} from './sdk-paths.mjs';
import {
  assertDirectoryPath,
  assertSafeSegment,
  collectRegularFiles,
  readRegularFile,
  readdirIfExists,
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

// Vite emits a hashed entry and may split the engine into additional JS chunks.
export async function verifyPagesBuild(distDir, origin) {
  const index = await readCheckedArtifact(join(distDir, 'index.html'), origin, '/');
  const match = /<script\b[^>]*\bsrc=["'](?:\.\/|\/)?assets\/(index-[\w-]+\.js)["']/i.exec(index.toString('utf8'));
  const assets = await collectRegularFiles(join(distDir, 'assets'));
  if (!match || !assets.has(match[1])) throw new Error('Missing built application entry script');
  for (const [name, bytes] of assets) {
    if (!/\.m?js$/.test(name)) continue;
    if (!bytes.length) throw new Error('Empty application script: ' + name);
    if (origin) await verifyRemoteArtifact(origin, 'assets/' + name, bytes);
  }
  await readCheckedArtifact(join(distDir, 'decodebox.html'), origin, '/decodebox.html');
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
  const seriesEntries = await readdirIfExists(join(distDir, 'sdk'));
  if (!seriesEntries) return;

  const obsoleteSet = new Set(OBSOLETE_ARCHIVE_DIRS);
  for (const series of seriesEntries) {
    if (series.isSymbolicLink()) {
      throw new Error(`Refusing symbolic link in sdk root: ${series.name}`);
    }
    if (!series.isDirectory() || !/^v\d+$/.test(series.name)) continue;

    const seriesDir = join(distDir, 'sdk', series.name);
    const versions = await readdirIfExists(seriesDir);
    if (!versions) continue;

    for (const ver of versions) {
      if (ver.isSymbolicLink()) {
        throw new Error(`Refusing symbolic link in sdk/${series.name}: ${ver.name}`);
      }
      assertSafeSegment(ver.name, 'archive directory');
      const relDir = `sdk/${series.name}/${ver.name}`;
      if (obsoleteSet.has(relDir)) {
        throw new Error(`Obsolete SDK archive directory still present: ${relDir}`);
      }
      if (!ver.isDirectory()) continue;

      const fullDir = join(distDir, relDir);
      const { digests, files } = await verifySha256Manifest(fullDir);
      if (origin) {
        await verifyRemoteArtifact(origin, `/${relDir}/SHA256SUMS`, files.get('SHA256SUMS'));
        for (const file of digests.keys()) {
          await verifyRemoteArtifact(origin, `/${relDir}/${file}`, files.get(file));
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
    await assertDirectoryPath(distDir, archiveRel);
    const archiveDir = join(distDir, archiveRel);
    const { digests, files } = await verifySha256Manifest(archiveDir);
    if (origin) {
      await verifyRemoteArtifact(origin, `${archivePath}/SHA256SUMS`, files.get('SHA256SUMS'));
      for (const file of digests.keys()) {
        await verifyRemoteArtifact(origin, `${archivePath}/${file}`, files.get(file));
      }
    }
    await smokeTestSdk(join(archiveDir, 'decodebox.js'), join(archiveDir, 'decodebox.mjs'));
    log(`Official archive ${archivePath} verified (${digests.size} artifacts)`);
    return;
  }

  const { files: stagingFiles } = await verifySha256Manifest(stagingDir);
  await assertDirectoryPath(distDir, 'sdk/v1');

  for (const [file, paths] of Object.entries(aliases)) {
    const expected = stagingFiles.get(file);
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
  if (origin) {
    for (const dir of OBSOLETE_ARCHIVE_DIRS) {
      const url = new URL(dir + '/decodebox.js', origin.replace(/\/?$/, '/'));
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
      if (response.status !== 404) throw new Error('Expected HTTP 404 for ' + url + ', got ' + response.status);
    }
  }
  await smokeTestSdk(join(distDir, 'api.js'), join(distDir, 'sdk/decodebox.mjs'));
}

function parseCliArgs(argv) {
  let mode = 'latest';
  let release;
  let site = false;
  let stagingDir = defaultStagingDir;
  const positional = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--release') {
      mode = 'release';
      release = argv[++i];
      if (!release) throw new Error('--release requires a version or tag.');
    } else if (arg === '--site') {
      site = true;
    } else if (arg === '--staging') {
      stagingDir = argv[++i];
      if (!stagingDir) throw new Error('--staging requires a path.');
    } else {
      positional.push(arg);
    }
  }
  return {
    mode,
    site,
    release,
    stagingDir,
    distDir: positional[0] ?? 'dist',
    origin: positional[1],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = parseCliArgs(process.argv.slice(2));
  if (options.site) await verifyPagesBuild(options.distDir, options.origin);
  await checkSdkDist(options);
}
