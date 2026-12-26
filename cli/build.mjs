import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import pin from './sdk.json' with { type: 'json' };
import {
  checkSize, officialSdkUrl, readSdkFile, sdkByteLimit, sdkFile, sha256, verify,
} from './sdk.mjs';

const snapshot = new URL('./vendor/decodebox.mjs.gz', import.meta.url);

async function save(file, bytes) {
  await mkdir(new URL('.', file), { recursive: true });
  const temp = new URL(`${file.href}.${randomUUID()}.tmp`);
  try {
    await writeFile(temp, bytes, { flag: 'wx' });
    try {
      await rename(temp, file);
    } catch (error) {
      // On Windows, renaming over an identical file that another process holds open can fail.
      if (error?.code !== 'EPERM' && error?.code !== 'EBUSY' && error?.code !== 'EACCES') {
        throw error;
      }
      let same = false;
      try {
        same = (await readSdkFile(file)).equals(bytes);
      } catch {
        throw error;
      }
      if (!same) throw error;
    }
  } finally {
    await rm(temp, { force: true });
  }
}

async function download() {
  const isArchiveVersion = typeof pin.engineVersion === 'string' &&
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.0$/.test(pin.engineVersion);
  if (!isArchiveVersion || pin.url !== officialSdkUrl) {
    throw new Error('Unexpected SDK URL');
  }
  const response = await fetch(pin.url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  const size = Number(response.headers.get('content-length'));
  if (!response.ok || size > sdkByteLimit) {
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
  // Published archives do not change, so a different digest needs a maintainer's attention.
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
  const bytes = gunzipSync(await readSdkFile(snapshot), { maxOutputLength: sdkByteLimit });
  verify(bytes);
  await save(sdkFile, bytes);
}
