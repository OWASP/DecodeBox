import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdtemp, open, readdir, rename, rm, rmdir, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { aliases } from './sdk-paths.mjs';
import { assertSafeSegment, withDirectory, withinDirectory } from './sdk-directories.mjs';

const READ_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
const bigint = { bigint: true };

export async function assertDirectoryPath(root, relativeDir = '') {
  const parts = relativeDir ? relativeDir.split('/') : [];
  parts.forEach(assertSafeSegment);
  try { await withDirectory(join(root, ...parts), () => {}); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function sameFileMetadata(a, b) {
  return a.ino === b.ino && a.size === b.size &&
    a.ctimeNs === b.ctimeNs && a.mtimeNs === b.mtimeNs;
}

function sameFile(a, b) {
  return a.dev === b.dev && sameFileMetadata(a, b);
}

async function matchesPath(path, entry, file) {
  if (!entry.isFile() || !sameFileMetadata(entry, file)) return false;
  if (process.platform !== 'win32' || entry.dev !== 0n) return entry.dev === file.dev;
  if (file.dev === 0n) return false;

  // Some Node versions on Windows omit the device ID from lstat(). Once the
  // other metadata matches, use a second handle to check the device ID as well.
  const handle = await open(path, READ_FLAGS);
  try {
    const current = await handle.stat(bigint);
    return current.isFile() && sameFile(current, file);
  } finally { await handle.close(); }
}

async function readChild(path) {
  const handle = await open(path, READ_FLAGS);
  try {
    const before = await handle.stat(bigint);
    const entry = await lstat(path, bigint);
    if (!before.isFile() || !entry.isFile()) throw new Error('Expected regular file, refusing symbolic link or directory: ' + path);
    if (!(await matchesPath(path, entry, before))) throw new Error('Replaced file: ' + path);
    const bytes = await handle.readFile();
    if (!sameFile(before, await handle.stat(bigint)) || BigInt(bytes.length) !== before.size ||
        !(await matchesPath(path, await lstat(path, bigint), before))) throw new Error('Replaced file during read: ' + path);
    return bytes;
  } finally { await handle.close(); }
}

export function readRegularFile(path) {
  const name = basename(path);
  assertSafeSegment(name);
  return withDirectory(dirname(path), dir => readChild(join(dir, name)));
}

async function walk(dir, prefix, files, skip) {
  const before = await stat(dir, bigint);
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? prefix + '/' + entry.name : entry.name;
    if (skip?.(rel)) continue;
    assertSafeSegment(entry.name);
    if (entry.isDirectory()) {
      await withinDirectory(dir, [entry.name], child => walk(child, rel, files, skip));
    } else if (entry.isFile()) {
      files.set(rel, await readChild(join(dir, entry.name)));
    } else {
      throw new Error('Refusing symbolic link or unsupported file: ' + rel);
    }
  }
  if (!sameFile(before, await stat(dir, bigint))) throw new Error('Replaced directory entries: ' + dir);
  return files;
}

export function collectRegularFiles(dir, { skip } = {}) {
  return withDirectory(dir, root => walk(root, '', new Map(), skip));
}

export function filesEqual(filesA, filesB) {
  if (filesA.size !== filesB.size) return false;
  for (const [rel, bytesA] of filesA) {
    const bytesB = filesB.get(rel);
    if (!bytesB || !bytesA.equals(bytesB)) return false;
  }
  return true;
}

// Install all four verified artifacts with one directory rename. Both the temporary
// name and the final version are relative to the same pinned directory.
export function installArchive(dir, files) {
  const version = basename(dir);
  assertSafeSegment(version);
  return withDirectory(dirname(dir), async (parent, install) => {
    const readExisting = () => withinDirectory(parent, [version], path => walk(path, '', new Map()));
    const compare = existing => {
      if (!filesEqual(files, existing)) throw new Error('Refusing to overwrite existing official SDK archive ' + dir);
      return true;
    };
    try { return compare(await readExisting()); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const temporary = await mkdtemp(join(parent, '.sdk-build-'));
    let installed = false;
    try {
      await withinDirectory(parent, [basename(temporary)], async path => {
        for (const [file, bytes] of files) {
          assertSafeSegment(file);
          const handle = await open(join(path, file), 'wx');
          try { await handle.writeFile(bytes); } finally { await handle.close(); }
        }
      });
      try {
        if (install) await install(temporary, version, false);
        else await rename(temporary, join(parent, version));
        installed = true;
      } catch (error) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
        return compare(await readExisting());
      }
      compare(await readExisting());
      return false;
    } finally {
      if (!installed) {
        await withinDirectory(parent, [basename(temporary)], async path => {
          for (const file of files.keys()) {
            assertSafeSegment(file);
            await rm(join(path, file), { force: true });
          }
        });
        await rmdir(temporary);
      }
    }
  }, true);
}

export async function writeVerifiedFiles(destDir, files, { exclusive = false } = {}) {
  await withDirectory(destDir, async (root, rootInstall) => {
    for (const [rel, bytes] of files) {
      const parts = rel.split('/');
      parts.forEach(assertSafeSegment);
      const name = parts.pop();
      const store = async (dir, install) => {
        const target = join(dir, name);
        const temporary = join(dir, '.sdk-' + randomUUID());
        const handle = await open(temporary, 'wx', 0o644);
        try {
          try { await handle.writeFile(bytes); } finally { await handle.close(); }
          // link installs exclusively; rename replaces the entry without following a link.
          if (install) await install(temporary, name, !exclusive);
          else if (exclusive) await link(temporary, target);
          else await rename(temporary, target);
          if (!(await readChild(target)).equals(bytes)) throw new Error('Installed bytes changed: ' + rel);
        } finally {
          await rm(temporary, { force: true });
        }
      };
      if (parts.length) await withinDirectory(root, parts, store, true);
      else await store(root, rootInstall);
    }
  }, true);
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
