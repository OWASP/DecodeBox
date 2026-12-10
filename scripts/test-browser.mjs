import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';

const suites = globSync('scripts/browser/*.mjs').sort();

// Node's --test glob succeeds with zero tests when it matches no files.
if (suites.length === 0) throw new Error('No browser regression suites found in scripts/browser');

const result = spawnSync(process.execPath, ['--test', ...suites], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
