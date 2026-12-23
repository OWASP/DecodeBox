import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';

const suites = globSync('scripts/browser/*.mjs').sort();

// Node's --test glob succeeds with zero tests when it matches no files.
if (suites.length === 0) throw new Error('No browser regression suites found in scripts/browser');

// Run suites sequentially so concurrent Vite servers and browsers do not contend
// on Windows runners, and bound each test so a hang fails instead of waiting 30m.
const result = spawnSync(
  process.execPath,
  ['--test', '--test-concurrency=1', '--test-timeout=120000', ...suites],
  { stdio: 'inherit' },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
