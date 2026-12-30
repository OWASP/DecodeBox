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

function publicMatch(match) {
  const { name, confidence } = match ?? {};
  if (typeof name !== 'string' || !name.trim() || !Number.isFinite(confidence)
    || confidence < 0 || confidence > 1) {
    throw new Error('Invalid identification match');
  }
  return { name, confidence };
}

async function identificationReport(sdk, input) {
  const { engineVersion, buildId } = sdk;
  const result = await sdk.identify(input);
  if (typeof engineVersion !== 'string' || !engineVersion.trim()
    || typeof buildId !== 'string' || !buildId.trim()
    || (result !== null && (!Array.isArray(result?.matches) || result.matches.length === 0))) {
    throw new Error('Invalid SDK identification result');
  }

  // The pinned SDK uses catalogue names. Its explanations can include literal salts.
  const matches = result === null ? [] : Array.from(result.matches, publicMatch);
  return { schemaVersion: 1, engineVersion, buildId, matches };
}

const sdk = await loadSdk();
parentPort.once('message', async ({ command, input, detectionLimitBytes }) => {
  switch (command) {
    case 'analyse':
      parentPort.postMessage(analysisReport(sdk, await sdk.analyse(input)));
      break;
    case 'detect':
      parentPort.postMessage(await detectionReport(sdk, input, detectionLimitBytes));
      break;
    case 'identify':
      parentPort.postMessage(await identificationReport(sdk, input));
      break;
    default:
      throw new Error('Invalid worker command');
  }
});
parentPort.postMessage(sdk.capabilities().maxInputLength);
