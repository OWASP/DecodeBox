import { parentPort } from 'node:worker_threads';
import { loadSdk } from './sdk.mjs';

// Review MAX_DETECT_BYTES in detection/detect.ts on SDK updates. It isn't in capabilities().
const detectionLimitBytes = 512 * 1024;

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

function detectionReport({ engineVersion, buildId }, candidates, inputBytes) {
  if (typeof engineVersion !== 'string' || typeof buildId !== 'string' || !Array.isArray(candidates)) {
    throw new Error('Invalid SDK detection result');
  }
  return {
    schemaVersion: 1, engineVersion, buildId,
    sampling: {
      limitBytes: detectionLimitBytes,
      inputExceedsLimit: inputBytes > detectionLimitBytes,
    },
    candidates: Array.from(candidates, publicCandidate),
  };
}

const sdk = await loadSdk();
parentPort.once('message', async ({ command, input }) => {
  const report = command === 'detect'
    ? detectionReport(sdk, await sdk.detect(input), input.byteLength)
    : analysisReport(sdk, await sdk.analyse(input));
  parentPort.postMessage(report);
});
parentPort.postMessage(sdk.capabilities().maxInputLength);
