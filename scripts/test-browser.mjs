import { spawnSync } from 'node:child_process';
import { globSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const suites = globSync('scripts/browser/*.mjs').sort();

// Node's --test glob succeeds with zero tests when it matches no files.
if (suites.length === 0) throw new Error('No browser regression suites found in scripts/browser');

const cacheRoot = mkdtempSync(join(tmpdir(), 'decodebox-browser-'));
try {
  // Serialize suites on Windows and other platforms. CI also limits the entire step
  // in case a timed-out test leaves an open handle behind.
  const result = spawnSync(
    process.execPath,
    ['--test', '--test-concurrency=1', '--test-timeout=120000', ...suites],
    { stdio: 'inherit', env: { ...process.env, DECODEBOX_BROWSER_CACHE_ROOT: cacheRoot } },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  // Vite can still write after server.close(). Wait until the test processes exit.
  rmSync(cacheRoot, { recursive: true, force: true, maxRetries: 3 });
}
