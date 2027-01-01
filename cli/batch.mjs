import { constants, fstatSync } from 'node:fs';
import { lstat, open, opendir, realpath } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { buffer } from 'node:stream/consumers';

const scanLimit = 10_000;

function deviceId(stat) {
  // On Windows, Node 22 can return a wider volume serial for lstat than for fstat.
  return process.platform === 'win32' ? BigInt.asUintN(32, stat.dev) : stat.dev;
}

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

async function readFile(path, limit) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error('Expected a regular file');
    if (stat.size > limit) return;
    // The stream end is inclusive. Read one extra byte in case the file grew.
    const bytes = await buffer(file.createReadStream({ end: limit, autoClose: false }));
    if (bytes.length <= limit) return bytes;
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
    const absolute = join(root, path);
    // The shell creates a redirected report before discovery. It can sort on either side of the cap.
    if (output.isFile()) {
      const stat = await lstat(absolute, { bigint: true }).catch(() => null);
      if (stat?.ino === output.ino && deviceId(stat) === deviceId(output)) continue;
    }
    if (files.length === maxFiles) {
      truncated = true;
      break;
    }
    let input;
    try {
      input = await readFile(absolute, limit);
    } catch {
      files.push({ path, status: 'error', error: { code: 'UNREADABLE_FILE' } });
      continue;
    }
    if (!input) {
      files.push({ path, status: 'error', error: { code: 'INPUT_TOO_LARGE' } });
      continue;
    }
    const { truncated: partial, findings, indicatorCounts } = await analyse(input);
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
