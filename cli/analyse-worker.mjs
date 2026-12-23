import { parentPort } from 'node:worker_threads';
import { loadSdk } from './sdk.mjs';

// Analysis runs in a worker so the CLI can stop it, even inside synchronous SDK code.

function report({ engineVersion, buildId }, { truncated, findings, indicators }) {
  const indicatorCounts = Object.create(null);
  for (const { kind } of indicators) indicatorCounts[kind] = (indicatorCounts[kind] ?? 0) + 1;
  return {
    schemaVersion: 1, engineVersion, buildId, truncated,
    findings: findings.map(({ id, severity, title, depth, path }) => ({
      id, severity, title, depth, path,
    })),
    indicatorCounts,
  };
}

const sdk = await loadSdk();
parentPort.once('message', async input => {
  parentPort.postMessage(report(sdk, await sdk.analyse(input)));
});
parentPort.postMessage(sdk.capabilities().maxInputLength);
