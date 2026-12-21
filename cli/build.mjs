import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { sdkFile, verify } from './sdk.mjs';

const snapshot = new URL('./vendor/decodebox.mjs.gz', import.meta.url);

async function save(file, bytes) {
  await mkdir(new URL('.', file), { recursive: true });
  const temp = new URL(`${file.href}.${process.pid}.tmp`);
  await writeFile(temp, bytes, { flag: 'wx' });
  await rename(temp, file);
}

if (process.argv[2] === '--snapshot') {
  const response = await fetch('https://decodebox.owasp.org/sdk/decodebox.mjs', {
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`SDK download failed (HTTP ${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  verify(bytes);
  await save(snapshot, gzipSync(bytes, { level: 9 }));
} else {
  const bytes = gunzipSync(await readFile(snapshot), { maxOutputLength: 4 * 1024 * 1024 });
  verify(bytes);
  await save(sdkFile, bytes);
}
