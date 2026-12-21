import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import pin from './sdk.json' with { type: 'json' };
import { sdkFile, sha256, verify } from './sdk.mjs';

const snapshot = new URL('./vendor/decodebox.mjs.gz', import.meta.url);
const limit = 8 * 1024 * 1024;

async function save(file, bytes) {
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
if (values.check) {
  // The public endpoint follows main, so even a new build ID changes the digest.
  if (!/^[0-9a-f]{64}$/.test(pin.sha256)) throw new Error('Invalid SDK SHA-256 pin');
  const observed = sha256(await readSource(await download()));
  if (observed !== pin.sha256) {
    console.log(`::warning::SDK SHA-256 changed. Pinned ${pin.sha256}, observed ${observed}`);
  }
} else if (values.snapshot) {
  const source = values.from === undefined ? await download() : createReadStream(values.from);
  const bytes = await readSource(source);
  verify(bytes);
  await save(snapshot, gzipSync(bytes, { level: 9 }));
} else {
  const bytes = gunzipSync(await readFile(snapshot), { maxOutputLength: limit });
  verify(bytes);
  await save(sdkFile, bytes);
}
