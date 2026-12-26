import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

export async function startBrowserServer() {
  const root = process.env.DECODEBOX_BROWSER_CACHE_ROOT;
  const cacheDir = mkdtempSync(join(root || tmpdir(), 'decodebox-vite-'));

  // Direct node --test runs have no parent runner to remove the cache.
  // Wait for pending Vite writes even if the browser failed to launch.
  if (!root) {
    process.once('exit', () => {
      rmSync(cacheDir, { recursive: true, force: true, maxRetries: 3 });
    });
  }

  const server = await createServer({
    cacheDir,
    server: { host: '127.0.0.1', port: 0, open: false },
  });
  try {
    await server.listen();
    return server;
  } catch (error) {
    await server.close();
    throw error;
  }
}
