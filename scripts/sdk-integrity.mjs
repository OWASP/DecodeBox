import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { aliases } from './sdk-paths.mjs';

const READ_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);

export function assertSafeSegment(name, label) {
  if (!name || name === '.' || name === '..' || name.toLowerCase() === '.git' || /[/\\]/.test(name)) {
    throw new Error(`Unsafe ${label}: ${name}`);
  }
}

// lstat each existing directory below the configured root before opening or creating
// artifacts. O_NOFOLLOW on the final file alone does not check its parent directories.
export async function assertDirectoryPath(root, relativeDir = '') {
  let dir = root;
  for (const segment of ['', ...(relativeDir ? relativeDir.split('/') : [])]) {
    if (segment) {
      assertSafeSegment(segment, 'directory');
      dir = join(dir, segment);
    }
    try {
      if (!(await lstat(dir)).isDirectory()) throw new Error('Expected directory, refusing link or file: ' + dir);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

/**
 * Opens a file once with no-follow semantics (where supported), verifies via the opened
 * FileHandle's stat() that it is a regular file, and reads bytes from the same handle.
 *
 * When O_NOFOLLOW is unavailable (Windows), performs a post-open lstat check on the
 * handle's (dev, ino) and file type to reject symlinks/junctions or path substitution.
 */
export async function readRegularFile(filePath) {
  const handle = await open(filePath, READ_FLAGS);
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new Error(`Expected regular file: ${filePath}`);
    }
    if (constants.O_NOFOLLOW === undefined) {
      const linkInfo = await lstat(filePath);
      if (!linkInfo.isFile() || linkInfo.dev !== info.dev || linkInfo.ino !== info.ino) {
        throw new Error(`Refusing symbolic link or replaced file: ${filePath}`);
      }
    }
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

export async function readdirIfExists(dirPath) {
  try {
    await assertDirectoryPath(dirPath);
    return await readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function walkRegularEntries(dir, entries, prefix = '', files = new Map(), skip) {
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (skip?.(rel)) continue;
    assertSafeSegment(entry.name, 'entry name');
    if (entry.isSymbolicLink()) {
      throw new Error(`Refusing symbolic link in directory: ${join(dir, entry.name)}`);
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const childEntries = await readdir(full, { withFileTypes: true });
      await walkRegularEntries(full, childEntries, rel, files, skip);
    } else if (entry.isFile()) {
      files.set(rel, await readRegularFile(full));
    } else {
      throw new Error(`Unsupported file type in directory: ${full}`);
    }
  }
  return files;
}

export async function collectRegularFiles(dir, { skip } = {}) {
  await assertDirectoryPath(dir);
  const entries = await readdir(dir, { withFileTypes: true });
  return walkRegularEntries(dir, entries, '', new Map(), skip);
}

export async function collectRegularFilesIfExists(dir) {
  const entries = await readdirIfExists(dir);
  if (entries === null) return null;
  return walkRegularEntries(dir, entries);
}

export function filesEqual(filesA, filesB) {
  if (filesA.size !== filesB.size) return false;
  for (const [rel, bytesA] of filesA) {
    const bytesB = filesB.get(rel);
    if (!bytesB || !bytesA.equals(bytesB)) return false;
  }
  return true;
}

export async function writeVerifiedFiles(destDir, files, { exclusive = false } = {}) {
  await mkdir(destDir, { recursive: true });
  const writeOptions = exclusive ? { flag: 'wx' } : undefined;
  for (const [rel, bytes] of files) {
    const target = join(destDir, rel);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes, writeOptions);
  }
}

export async function sha256File(filePath) {
  return createHash('sha256').update(await readRegularFile(filePath)).digest('hex');
}

export async function verifySha256Manifest(dir) {
  const files = await collectRegularFiles(dir);
  const digests = new Map();
  const lines = [];
  for (const name of Object.keys(aliases)) {
    const bytes = files.get(name);
    if (!bytes?.length) throw new Error('Empty or missing SDK artifact: ' + join(dir, name));
    const hash = createHash('sha256').update(bytes).digest('hex');
    digests.set(name, hash);
    lines.push(hash + '  ' + name);
  }
  const expected = Buffer.from(lines.join('\n') + '\n');
  if (!files.get('SHA256SUMS')?.equals(expected)) {
    throw new Error('SHA256SUMS checksum mismatch or invalid manifest in ' + dir);
  }
  for (const name of files.keys()) {
    if (name !== 'SHA256SUMS' && !digests.has(name)) throw new Error('Unexpected unverified file in ' + dir + ': ' + name);
  }
  return { digests, files };
}
