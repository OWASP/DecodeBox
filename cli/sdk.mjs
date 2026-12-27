import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import pin from './sdk.json' with { type: 'json' };

export const sdkFile = new URL('./dist/decodebox.mjs', import.meta.url);
export const sdkByteLimit = 8 * 1024 * 1024;
export const officialSdkUrl =
  `https://decodebox.owasp.org/sdk/v1/${pin.engineVersion}/decodebox.mjs`;

export function checkSize(size) {
  if (size > sdkByteLimit) throw new Error('SDK exceeds 8 MiB');
}

export async function readSdkFile(file) {
  const handle = await open(file, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('SDK path is not a regular file');
    checkSize(stat.size);
    const chunks = [];
    const buffer = Buffer.alloc(64 * 1024);
    let size = 0;
    let bytesRead = 0;
    do {
      ({ bytesRead } = await handle.read(buffer, 0, buffer.length, null));
      size += bytesRead;
      checkSize(size);
      if (bytesRead > 0) chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
    } while (bytesRead > 0);
    return Buffer.concat(chunks, size);
  } finally {
    await handle.close();
  }
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function verify(bytes) {
  if (sha256(bytes) !== pin.sha256) {
    throw Object.assign(new Error('DecodeBox SDK SHA-256 mismatch'), { code: 'SDK_INTEGRITY' });
  }
}

export async function loadSdk() {
  const bytes = await readSdkFile(sdkFile);
  verify(bytes);
  // Import the exact bytes we checked, without reopening a replaceable file.
  const { default: sdk } = await import('data:text/javascript;base64,' + bytes.toString('base64'));
  await sdk.ready;
  return sdk;
}
