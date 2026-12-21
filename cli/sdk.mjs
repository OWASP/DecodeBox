import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pin from './sdk.json' with { type: 'json' };

export const sdkFile = new URL('./dist/decodebox.mjs', import.meta.url);

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function verify(bytes) {
  if (sha256(bytes) !== pin.sha256) {
    throw Object.assign(new Error('DecodeBox SDK SHA-256 mismatch'), { code: 'SDK_INTEGRITY' });
  }
}

export async function loadSdk() {
  const bytes = await readFile(sdkFile);
  verify(bytes);
  // Import the exact bytes we checked, without reopening a replaceable file.
  const { default: sdk } = await import('data:text/javascript;base64,' + bytes.toString('base64'));
  await sdk.ready;
  return sdk;
}
