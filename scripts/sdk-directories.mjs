import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, mkdir, open } from 'node:fs/promises';
import { join, parse, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

let broker;
let nextId = 0;
function windowsBroker() {
  if (broker) return broker;
  const child = spawn(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-File', fileURLToPath(new URL('./windows-directory-lock.ps1', import.meta.url))],
    { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const pending = [];
  let ended = false;
  const client = {
    users: 0,
    timer: undefined,
    request(message) {
      return new Promise((resolve, reject) => {
        if (ended) return reject(new Error('Directory lock helper exited'));
        pending.push({ resolve, reject });
        child.stdin.write(JSON.stringify(message) + '\n');
      });
    },
    close() {
      if (broker === client) broker = undefined;
      child.stdin.end();
    },
  };
  function fail(error) {
    ended = true;
    if (broker === client) broker = undefined;
    for (const request of pending.splice(0)) request.reject(error);
  }
  child.on('error', fail);
  child.stdin.on('error', fail);
  child.on('close', () => fail(new Error('Directory lock helper exited')));
  createInterface({ input: child.stdout }).on('line', line => {
    const request = pending.shift();
    if (!request) return;
    try {
      const result = JSON.parse(line);
      if (result.error) {
        const code = { 2: 'ENOENT', 3: 'ENOENT', 5: 'EACCES', 32: 'EBUSY', 80: 'EEXIST', 183: 'EEXIST' }[result.code];
        throw Object.assign(new Error((code ? code + ': ' : '') + result.error), { code });
      }
      request.resolve();
    } catch (error) { request.reject(error); }
  });
  return broker = client;
}

async function windowsDirectory(path, create, use) {
  const client = windowsBroker();
  clearTimeout(client.timer);
  client.users++;
  const id = ++nextId;
  try {
    await client.request({ op: 'lock', id, path, create });
    const install = (source, name, replace) => client.request({ op: 'install', id, source, name, replace });
    try { return await use(path, install); }
    finally { await client.request({ op: 'release', id }); }
  } finally {
    if (--client.users === 0) client.timer = setTimeout(() => client.close(), 500);
  }
}

async function pinnedDirectory(path, create, use) {
  if (process.platform === 'win32') return windowsDirectory(path, create, use);
  if (create) {
    try { await mkdir(path); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  } catch (error) {
    if (['ELOOP', 'ENOTDIR'].includes(error.code)) throw new Error('Expected directory, refusing link or file: ' + path);
    throw error;
  }
  try {
    const pinned = await handle.stat({ bigint: true });
    const base = process.platform === 'linux' ? '/proc/self/fd' : '/dev/fd';
    // macOS /dev/fd entries cannot be traversed. Address the open directory by volume and file ID.
    const directory = process.platform === 'darwin' ? `/.vol/${pinned.dev}/${pinned.ino}` : join(base, String(handle.fd));
    const result = await use(directory);
    const current = await lstat(path, { bigint: true });
    if (current.dev !== pinned.dev || current.ino !== pinned.ino) throw new Error('Replaced directory: ' + path);
    return result;
  } finally { await handle.close(); }
}

export function assertSafeSegment(name) {
  if (!name || name === '.' || name === '..' || name.toLowerCase() === '.git' || /[/\\]/.test(name) ||
      name.includes('\0') || (process.platform === 'win32' && (/[<>:"|?*]|[. ]$/u.test(name) ||
        [...name].some(character => character.charCodeAt(0) < 32) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)))) {
    throw new Error('Unsafe path segment: ' + name);
  }
}

// Walk relative to an open directory. Never resolve a checked parent again by its original name.
export function withinDirectory(parent, segments, use, create = false) {
  if (!segments.length) return use(parent);
  const [name, ...rest] = segments;
  assertSafeSegment(name);
  return pinnedDirectory(join(parent, name), create, rest.length ? dir => withinDirectory(dir, rest, use, create) : use);
}

export function withDirectory(path, use, create = false) {
  const absolute = resolve(path);
  if (process.platform === 'win32') return windowsDirectory(absolute, create, use);
  const root = parse(absolute).root;
  const parts = absolute.slice(root.length).split(sep).filter(Boolean);
  return withinDirectory(root, parts, use, create);
}
