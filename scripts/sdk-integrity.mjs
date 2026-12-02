import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export function assertSafeSegment(name, label) {
  if (!name || name === '.' || name === '..' || /[/\\]/.test(name)) {
    throw new Error(`Unsafe ${label}: ${name}`);
  }
}

export async function pathExists(targetPath) {
  try {
    await lstat(targetPath);
    return true;
  } catch (error) {
    if (error && error.code === 'ENOENT') return false;
    throw error;
  }
}

export async function readRegularFile(filePath) {
  const info = await lstat(filePath);
  if (!info.isFile()) {
    throw new Error(`Expected regular file: ${filePath}`);
  }
  return readFile(filePath);
}

export async function collectRegularFiles(dir, prefix = '', files = new Map()) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    assertSafeSegment(entry.name, 'entry name');
    if (entry.isSymbolicLink()) {
      throw new Error(`Refusing symbolic link in directory: ${join(dir, entry.name)}`);
    }
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectRegularFiles(full, rel, files);
    } else if (entry.isFile()) {
      files.set(rel, await readFile(full));
    } else {
      throw new Error(`Unsupported file type in directory: ${full}`);
    }
  }
  return files;
}

export async function directoriesEqual(dirA, dirB) {
  const [filesA, filesB] = await Promise.all([
    collectRegularFiles(dirA),
    collectRegularFiles(dirB),
  ]);
  if (filesA.size !== filesB.size) return false;
  for (const [rel, bytesA] of filesA) {
    const bytesB = filesB.get(rel);
    if (!bytesB || !bytesA.equals(bytesB)) return false;
  }
  return true;
}

export async function copyRegularDirectory(srcDir, destDir) {
  const files = await collectRegularFiles(srcDir);
  await mkdir(destDir, { recursive: true });
  for (const rel of files.keys()) {
    const target = join(destDir, rel);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(srcDir, rel), target);
  }
}

export async function sha256File(filePath) {
  return createHash('sha256').update(await readRegularFile(filePath)).digest('hex');
}

export async function verifySha256Manifest(
  dir,
  { requiredFiles = [], strictExtras = false } = {},
) {
  const manifestPath = join(dir, 'SHA256SUMS');
  const manifestRaw = await readRegularFile(manifestPath);
  const manifestText = manifestRaw.toString('utf8');
  if (!manifestText.endsWith('\n') || manifestText.includes('\r')) {
    throw new Error(`Invalid SHA256SUMS line endings in ${manifestPath}`);
  }
  const lines = manifestText.slice(0, -1).split('\n').filter(Boolean);
  if (lines.length === 0) {
    throw new Error(`Empty SHA256SUMS manifest: ${manifestPath}`);
  }

  const digests = new Map();
  for (const line of lines) {
    const match = /^([a-f0-9]{64}) {2}([^\s/\\]+)$/.exec(line);
    if (!match) {
      throw new Error(`Invalid SHA256SUMS entry in ${manifestPath}: ${line}`);
    }
    const [, expectedDigest, filename] = match;
    if (digests.has(filename)) {
      throw new Error(`Duplicate SHA256SUMS entry for ${filename} in ${manifestPath}`);
    }
    const bytes = await readRegularFile(join(dir, filename));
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
      throw new Error(`Missing ${file} in ${manifestPath}`);
    }
  }

  if (strictExtras) {
    const actualFiles = await collectRegularFiles(dir);
    for (const rel of actualFiles.keys()) {
      if (rel !== 'SHA256SUMS' && !digests.has(rel)) {
        throw new Error(`Unexpected unverified file in ${dir}: ${rel}`);
      }
    }
  }

  return digests;
}
