import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import pin from './sdk.json' with { type: 'json' };
import { sdkFile, verify } from './sdk.mjs';

const snapshot = new URL('./vendor/decodebox.mjs.gz', import.meta.url);
const limit = 8 * 1024 * 1024;

async function save(file, bytes) {
  // A parallel test or editor may have the verified file open on Windows.
  try {
    if ((await lstat(file)).isFile() && (await readFile(file)).equals(bytes)) return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await mkdir(new URL('.', file), { recursive: true });
  const temp = new URL(`${file.href}.${randomUUID()}.tmp`);
  try {
    await writeFile(temp, bytes, { flag: 'wx' });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}

function checkSize(size) {
  if (size > limit) throw new Error('SDK exceeds 8 MiB');
}

async function download() {
  const response = await fetch(pin.url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  const size = Number(response.headers.get('content-length'));
  if (!response.ok || size > limit) {
    await response.body?.cancel();
    checkSize(size);
    throw new Error(`SDK download failed (HTTP ${response.status})`);
  }
  return response.body;
}

async function readSource(stream) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    checkSize(size);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

const { values } = parseArgs({ options: {
  snapshot: { type: 'boolean' }, from: { type: 'string' }, check: { type: 'boolean' },
} });
if ((values.from !== undefined && !values.snapshot) || (values.check && values.snapshot)) {
  throw new Error('Use --snapshot [--from <file>] or --check');
}
if (values.snapshot || values.check) {
  const source = values.from === undefined ? await download() : createReadStream(values.from);
  const bytes = await readSource(source);
  verify(bytes);
  if (values.snapshot) await save(snapshot, gzipSync(bytes, { level: 9 }));
} else {
  const bytes = gunzipSync(await readFile(snapshot), { maxOutputLength: limit });
  verify(bytes);
  await save(sdkFile, bytes);
}
