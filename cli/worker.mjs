import { parentPort } from 'node:worker_threads';
import { loadSdk } from './sdk.mjs';

function analysisReport({ engineVersion, buildId }, { truncated, findings, indicators }) {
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

// Even format labels can contain recovered parameters. Only project these two fields.
function publicCandidate({ id, confidence }) {
  if (typeof id !== 'string' || !id || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new Error('Invalid detection candidate');
  }
  return { id, confidence };
}

async function detectionReport(sdk, input, limitBytes) {
  const { engineVersion, buildId } = sdk;
  const inputExceedsLimit = input.byteLength > limitBytes;
  const candidates = await sdk.detect(input);
  if (typeof engineVersion !== 'string' || typeof buildId !== 'string' || !Array.isArray(candidates)) {
    throw new Error('Invalid SDK detection result');
  }
  return {
    schemaVersion: 1, engineVersion, buildId,
    sampling: { limitBytes, inputExceedsLimit },
    candidates: Array.from(candidates, publicCandidate),
  };
}

const sdk = await loadSdk();
parentPort.once('message', async ({ command, input, detectionLimitBytes }) => {
  const report = command === 'detect'
    ? await detectionReport(sdk, input, detectionLimitBytes)
    : analysisReport(sdk, await sdk.analyse(input));
  parentPort.postMessage(report);
});
parentPort.postMessage(sdk.capabilities().maxInputLength);
