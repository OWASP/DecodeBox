import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const sdkFile = new URL('./dist/decodebox.mjs', import.meta.url);

// Reviewed against a clean build of OWASP/DecodeBox at 23a0d2115b5c.
const sha256 = '556bb5f114ca65ab873b87ac9632ecb2da31349cf8c304bd987546d574c542b1';

export function verify(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error('DecodeBox SDK SHA-256 mismatch');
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
