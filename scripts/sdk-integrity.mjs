import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const READ_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);

export function assertSafeSegment(name, label) {
  if (!name || name === '.' || name === '..' || /[/\\]/.test(name)) {
    throw new Error(`Unsafe ${label}: ${name}`);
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

export async function readRegularFileIfExists(filePath) {
  try {
    return await readRegularFile(filePath);
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function readdirIfExists(dirPath) {
  try {
    return await readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function walkRegularEntries(dir, entries, prefix = '', files = new Map()) {
  for (const entry of entries) {
    assertSafeSegment(entry.name, 'entry name');
    if (entry.isSymbolicLink()) {
      throw new Error(`Refusing symbolic link in directory: ${join(dir, entry.name)}`);
    }
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const childEntries = await readdir(full, { withFileTypes: true });
      await walkRegularEntries(full, childEntries, rel, files);
    } else if (entry.isFile()) {
      files.set(rel, await readRegularFile(full));
    } else {
      throw new Error(`Unsupported file type in directory: ${full}`);
    }
  }
  return files;
}

export async function collectRegularFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return walkRegularEntries(dir, entries);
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

export async function directoriesEqual(dirA, dirB) {
  const [filesA, filesB] = await Promise.all([
    collectRegularFiles(dirA),
    collectRegularFiles(dirB),
  ]);
  return filesEqual(filesA, filesB);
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

export async function copyRegularDirectory(srcDir, destDir, { exclusive = false } = {}) {
  const files = await collectRegularFiles(srcDir);
  await writeVerifiedFiles(destDir, files, { exclusive });
  return files;
}

export async function sha256File(filePath) {
  return createHash('sha256').update(await readRegularFile(filePath)).digest('hex');
}

export async function verifySha256Manifest(
  dir,
  { requiredFiles = [], strictExtras = false } = {},
) {
  const files = await collectRegularFiles(dir);
  const manifestRaw = files.get('SHA256SUMS');
  if (!manifestRaw) {
    throw new Error(`Missing SHA256SUMS manifest: ${join(dir, 'SHA256SUMS')}`);
  }
  const manifestText = manifestRaw.toString('utf8');
  if (!manifestText.endsWith('\n') || manifestText.includes('\r')) {
    throw new Error(`Invalid SHA256SUMS line endings in ${join(dir, 'SHA256SUMS')}`);
  }
  const lines = manifestText.slice(0, -1).split('\n').filter(Boolean);
  if (lines.length === 0) {
    throw new Error(`Empty SHA256SUMS manifest: ${join(dir, 'SHA256SUMS')}`);
  }

  const digests = new Map();
  for (const line of lines) {
    const match = /^([a-f0-9]{64}) {2}([^\s/\\]+)$/.exec(line);
    if (!match) {
      throw new Error(`Invalid SHA256SUMS entry in ${join(dir, 'SHA256SUMS')}: ${line}`);
    }
    const [, expectedDigest, filename] = match;
    if (digests.has(filename)) {
      throw new Error(`Duplicate SHA256SUMS entry for ${filename} in ${join(dir, 'SHA256SUMS')}`);
    }
    const bytes = files.get(filename);
    if (!bytes) {
      throw new Error(`Missing SDK artifact referenced by manifest: ${join(dir, filename)}`);
    }
    if (!bytes.length) {
      throw new Error(`Empty SDK artifact: ${join(dir, filename)}`);
    }
    const actualDigest = createHash('sha256').update(bytes).digest('hex');
    if (actualDigest !== expectedDigest) {
      throw new Error(`SHA256SUMS checksum mismatch for ${join(dir, filename)}`);
    }
    digests.set(filename, expectedDigest);
  }

  for (const file of requiredFiles) {
    if (!digests.has(file)) {
      throw new Error(`Missing ${file} in ${join(dir, 'SHA256SUMS')}`);
    }
  }

  if (strictExtras) {
    for (const rel of files.keys()) {
      if (rel !== 'SHA256SUMS' && !digests.has(rel)) {
        throw new Error(`Unexpected unverified file in ${dir}: ${rel}`);
      }
    }
  }

  return { digests, files };
}
