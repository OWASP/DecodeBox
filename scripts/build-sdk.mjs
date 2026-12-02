import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { generateDtsBundle } from 'dts-bundle-generator';
import { build } from 'vite';
import {
  aliases,
  archivePathFor,
  projectVersion,
  stagingDir as defaultStagingDir,
} from './sdk-paths.mjs';
import {
  assertDirectoryPath,
  collectRegularFilesIfExists,
  filesEqual,
  readRegularFile,
  sha256File,
  verifySha256Manifest,
} from './sdk-integrity.mjs';

function resolveBuildId() {
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (/^[0-9a-f]{7,40}$/i.test(sha)) return sha.slice(0, 12).toLowerCase();
  } catch {
    // Fall back to CI metadata when .git is absent.
  }
  const envSha = process.env.GITHUB_SHA?.trim();
  if (envSha && /^[0-9a-f]{7,40}$/i.test(envSha)) {
    return envSha.slice(0, 12).toLowerCase();
  }
  return 'unknown';
}

async function bundleSdkInto(targetDir, buildId) {
  const projectNotice = (
    await Promise.all(['NOTICE', 'LICENSE'].map((file) => readFile(file, 'utf8')))
  )
    .join('\n')
    .replaceAll('\r\n', '\n');

  await mkdir(targetDir, { recursive: true });
  for (const [entry, format, name] of [
    ['classic', 'iife', 'decodebox.js'],
    ['index', 'es', 'decodebox.mjs'],
  ]) {
    await build({
      configFile: false,
      publicDir: false,
      define: {
        __SDK_BUILD_ID__: JSON.stringify(buildId),
      },
      resolve: {
        // Keep dependency paths in ESM region comments relative to this distribution's project.
        preserveSymlinks: true,
        conditions: ['module', 'production'],
        mainFields: ['module', 'main'],
      },
      plugins: [
        {
          name: 'whatwg-url-encoding',
          enforce: 'pre',
          // The parser constructs these encoders at import time. Scope the standard
          // implementations to that module so an embedding application's globals stay intact.
          transform(code, id) {
            if (id.replaceAll('\\', '/').endsWith('/whatwg-url/lib/encoding.js')) {
              return (
                "const { TextEncoder, TextDecoder } = require('@exodus/bytes/encoding.js');\n" +
                code
              );
            }
          },
        },
      ],
      build: {
        target: 'es2022',
        emptyOutDir: false,
        outDir: targetDir,
        minify: 'oxc',
        license: { fileName: 'bundled-licenses.txt' },
        lib: {
          entry: resolve('src/sdk/' + entry + '.ts'),
          name: 'DecodeBoxSDK',
          formats: [format],
          fileName: () => name,
        },
        rolldownOptions: { platform: 'neutral', output: { codeSplitting: false } },
      },
    });
    const licensePath = join(targetDir, 'bundled-licenses.txt');
    const notices = projectNotice + '\n' + (await readRegularFile(licensePath)).toString('utf8');
    // Classic scripts can inherit a legacy document encoding when the host omits a charset.
    // A UTF-8 signature preserves Unicode literals on extensionless static hosts.
    if (format === 'iife') {
      const code = await readRegularFile(join(targetDir, name));
      await writeFile(join(targetDir, name), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), code]));
    }
    await appendFile(
      join(targetDir, name),
      '\n/*!\n' + notices.replaceAll('*/', '* /') + '\n*/\n',
    );
    await unlink(licensePath);
  }

  const [types] = generateDtsBundle(
    [{ filePath: 'src/sdk/index.ts', output: { noBanner: true, exportReferencedTypes: false } }],
    { preferredConfigPath: 'tsconfig.json' },
  );
  await writeFile(join(targetDir, 'decodebox.d.mts'), types);

  const checksums = [];
  for (const file of Object.keys(aliases)) {
    const digest = await sha256File(join(targetDir, file));
    checksums.push(`${digest}  ${file}`);
  }
  await writeFile(join(targetDir, 'SHA256SUMS'), checksums.join('\n') + '\n');
  const { files } = await verifySha256Manifest(targetDir);
  return files;
}

/**
 * Builds the SDK in either `latest` mode (writes to stagingDir and updates dist aliases only)
 * or `release` mode (writes immutable milestone archive under `outDir/sdk/v1/<version>` only).
 */
export async function buildSdk({
  mode = 'latest',
  release,
  stagingDir = defaultStagingDir,
  distDir = 'dist',
  outDir = 'dist',
} = {}) {
  const buildId = resolveBuildId();

  if (mode === 'latest') {
    await assertDirectoryPath(stagingDir);
    await assertDirectoryPath(distDir, 'sdk/v1');
    const stagingFiles = await bundleSdkInto(stagingDir, buildId);
    for (const [file, paths] of Object.entries(aliases)) {
      const bytes = stagingFiles.get(file);
      for (const aliasPath of paths) {
        const target = join(distDir, aliasPath.slice(1));
        await mkdir(dirname(target), { recursive: true });
        // Replace the directory entry atomically. An old alias could be a link.
        const temporary = target + '.' + randomUUID() + '.tmp';
        await writeFile(temporary, bytes, { flag: 'wx' });
        try {
          await rename(temporary, target);
        } finally {
          await rm(temporary, { force: true });
        }
      }
    }
    return { mode: 'latest', stagingDir, distDir, buildId };
  }

  if (mode !== 'release') {
    throw new Error(`Unsupported SDK build mode: ${mode}`);
  }

  const archivePath = archivePathFor(release);
  const version = archivePath.split('/').pop();
  if (version !== projectVersion) {
    throw new Error(
      `Release version ${version} does not match package.json version ${projectVersion}.`,
    );
  }

  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const tag = 'refs/tags/v' + version;
  if (git('rev-parse', '--verify', tag + '^{commit}') !== git('rev-parse', 'HEAD')) {
    throw new Error('Check out the exact release tag ' + tag + ' before building its archive.');
  }
  if (git('status', '--porcelain', '--untracked-files=normal')) {
    throw new Error('Official SDK archives require a clean tag checkout.');
  }
  const archiveDir = join(outDir, archivePath.slice(1));
  await assertDirectoryPath(outDir, archivePath.slice(1));
  await mkdir(dirname(archiveDir), { recursive: true });
  const tempDir = await mkdtemp(join(dirname(archiveDir), '.sdk-build-'));
  try {
    const tempFiles = await bundleSdkInto(tempDir, buildId);
    // Rename a complete directory on the same filesystem. A concurrent builder can only
    // have installed another complete, nonempty archive at this destination.
    let existing = await collectRegularFilesIfExists(archiveDir);
    if (existing === null) {
      try {
        await rename(tempDir, archiveDir);
        return { mode: 'release', version, archivePath, archiveDir, buildId, unchanged: false };
      } catch (error) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code)) throw error;
        existing = await collectRegularFilesIfExists(archiveDir);
        if (existing === null) throw error;
      }
    }
    if (!filesEqual(tempFiles, existing)) {
      throw new Error('Refusing to overwrite existing official SDK archive ' + archivePath);
    }
    return { mode: 'release', version, archivePath, archiveDir, buildId, unchanged: true };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    release: { type: 'string' },
    'staging-dir': { type: 'string' },
    'dist-dir': { type: 'string' },
    'out-dir': { type: 'string' },
  } });
  await buildSdk({
    mode: values.release === undefined ? 'latest' : 'release',
    release: values.release,
    stagingDir: values['staging-dir'],
    distDir: values['dist-dir'],
    outDir: values['out-dir'],
  });
}
