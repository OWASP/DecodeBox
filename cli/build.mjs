import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { sdkFile, verify } from './sdk.mjs';

try {
  verify(await readFile(sdkFile));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;

  const response = await fetch('https://decodebox.owasp.org/sdk/decodebox.mjs', {
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`SDK download failed (HTTP ${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  verify(bytes);
  await mkdir(new URL('.', sdkFile), { recursive: true });
  await writeFile(sdkFile, bytes, { flag: 'wx' });
}
