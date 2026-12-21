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
  verify(await readFile(sdkFile));
  const { default: sdk } = await import(sdkFile.href);
  await sdk.ready;
  return sdk;
}
