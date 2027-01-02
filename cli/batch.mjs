import { constants, fstatSync } from 'node:fs';
import { lstat, open, opendir, realpath } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { buffer } from 'node:stream/consumers';

const scanLimit = 10_000;

async function listFiles(root, recursive) {
  const files = [];
  const directories = [''];
  let scanned = 0;
  while (directories.length) {
    const relative = directories.pop();
    const path = join(root, relative);
    if (!(await lstat(path)).isDirectory()) throw new Error('Expected a directory');
    const directory = await opendir(path);
    for await (const entry of directory) {
      // Sorting a partial directory would make the chosen files depend on filesystem order.
      if (++scanned > scanLimit) throw Object.assign(new Error(), { code: 'SCAN_LIMIT' });
      const name = relative ? relative + '/' + entry.name : entry.name;
      if (entry.isFile()) files.push(name);
      else if (recursive && entry.isDirectory()) directories.push(name);
    }
  }
  return files.sort();
}

async function readFile(path, limit, output, atLimit) {
  if (atLimit && !output.isFile()) return {};
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat({ bigint: true });
    if (!stat.isFile()) throw new Error('Expected a regular file');
    // Compare open handles because Windows path and handle stats can disagree.
    if (output.isFile() && stat.ino === output.ino && stat.dev === output.dev) return { skip: true };
    if (atLimit || stat.size > limit) return {};
    // The stream end is inclusive. Read one extra byte in case the file grew.
    const bytes = await buffer(file.createReadStream({ end: limit, autoClose: false }));
    return bytes.length <= limit ? { input: bytes } : {};
  } finally {
    await file.close();
  }
}

export async function batchReport(sdk, { source, recursive, maxFiles, limit }, analyse) {
  let root, paths;
  try {
    // Resolve parent links before collapsing "..", leaving the final component for lstat.
    while (source !== '.' && basename(source) === '.') source = dirname(source);
    root = basename(source) === '..'
      ? await realpath(source)
      : join(await realpath(dirname(source)), basename(source));
    paths = await listFiles(root, recursive);
  } catch (error) {
    throw Object.assign(new Error('Cannot scan batch directory'), {
      code: error.code === 'SCAN_LIMIT' ? 'BATCH_SCAN_LIMIT' : 'BATCH_INPUT',
    });
  }

  const output = fstatSync(1, { bigint: true });
  const files = [];
  let truncated = false;
  for (const path of paths) {
    const atLimit = files.length === maxFiles;
    const result = await readFile(join(root, path), limit, output, atLimit)
      .catch(() => ({ error: 'UNREADABLE_FILE' }));
    if (result.skip) continue;
    if (atLimit) {
      truncated = true;
      break;
    }
    if (!result.input) {
      files.push({ path, status: 'error', error: { code: result.error ?? 'INPUT_TOO_LARGE' } });
      continue;
    }
    const { truncated: partial, findings, indicatorCounts } = await analyse(result.input);
    files.push({ path, status: 'success', truncated: partial, findings, indicatorCounts });
  }
  const failed = files.filter(file => file.status === 'error').length;
  return {
    schemaVersion: 1, engineVersion: sdk.engineVersion, buildId: sdk.buildId,
    truncated, limits: { maxFiles }, limitReached: truncated ? 'maxFiles' : null,
    summary: { attempted: files.length, successful: files.length - failed, failed },
    files,
  };
}
