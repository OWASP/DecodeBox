import { parentPort, workerData } from 'node:worker_threads';
import { batchReport } from './batch.mjs';
import { loadSdk } from './sdk.mjs';

// SDK 0.4.0 stops scanning findings at 128 KiB without setting its truncation flag.
function exceedsScanLimit(node) {
  return node.output.length > 128 * 1024 || node.children.some(exceedsScanLimit);
}

function analysisReport({ engineVersion, buildId }, { root, truncated, findings, indicators }) {
  const indicatorCounts = Object.create(null);
  for (const { kind } of indicators) indicatorCounts[kind] = (indicatorCounts[kind] ?? 0) + 1;
  return {
    schemaVersion: 1, engineVersion, buildId,
    truncated: truncated || (engineVersion === '0.4.0' && exceedsScanLimit(root)),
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

const terminationReasons = new Set([
  'identified', 'plain', 'remainder', 'tooShort', 'depth', 'budget', 'cycle', 'failed',
]);

async function autoDecodeReport(sdk, input, options) {
  const { engineVersion, buildId } = sdk;
  let layer = await sdk.autoDecode(input, options);
  const layers = [];
  const limit = Math.max(1, options.maxDepth);

  // The pinned SDK returns one primary chain. Its alternatives and embedded
  // matches contain input-derived data, as do the layer labels and arguments.
  for (let depth = 0; depth <= limit; depth++) {
    if (layer?.depth !== depth || !Array.isArray(layer.children) || layer.children.length > 1) {
      break;
    }
    if (depth > 0) {
      const id = Array.isArray(layer.steps) && layer.steps.length === depth
        ? layer.steps[depth - 1]?.opId : undefined;
      const { confidence } = layer;
      if (typeof id !== 'string' || !id.trim() || !Number.isFinite(confidence)
        || confidence < 0 || confidence > 1) break;
      layers.push({ id, confidence });
    }
    if (layer.children.length === 0) {
      const { reason, complete } = layer.terminus ?? {};
      if (typeof engineVersion !== 'string' || !engineVersion.trim()
        || typeof buildId !== 'string' || !buildId.trim()
        || !terminationReasons.has(reason) || typeof complete !== 'boolean') break;
      return { schemaVersion: 1, engineVersion, buildId, layers, termination: { reason, complete } };
    }
    layer = layer.children[0];
  }
  throw new Error('Invalid SDK automatic decoding result');
}

const bakeOutputTypes = new Set(['text', 'json', 'bytes', 'image']);

function parseRecipe(bytes) {
  let recipe;
  try {
    recipe = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw Object.assign(new Error('Invalid recipe JSON'), { code: 'INVALID_RECIPE_JSON' });
  }
  if (!Array.isArray(recipe) && !Array.isArray(recipe?.steps)) {
    throw Object.assign(new Error('Expected a recipe steps array'), { code: 'INVALID_INPUT' });
  }
  return recipe;
}

async function bakeReport(sdk, input, recipe, includeOutput) {
  const { engineVersion, buildId } = sdk;
  const result = await sdk.bake(input, recipe);
  const { completedOperations, outputType, byteLength, output, error } = result ?? {};
  if (error !== undefined) {
    const { stepIndex } = error ?? {};
    const steps = Array.isArray(recipe) ? recipe : recipe?.steps;
    if (Number.isSafeInteger(stepIndex) && stepIndex >= 0 && stepIndex < steps?.length) {
      throw Object.assign(new Error('Recipe step failed'), { code: 'BAKE_STEP_FAILED', stepIndex });
    }
    throw new Error('Invalid SDK recipe error');
  }
  if (typeof engineVersion !== 'string' || !engineVersion.trim()
    || typeof buildId !== 'string' || !buildId.trim()
    || !bakeOutputTypes.has(outputType) || typeof output !== 'string'
    || !Number.isSafeInteger(byteLength) || byteLength < 0
    || !Array.isArray(completedOperations)) {
    throw new Error('Invalid SDK recipe result');
  }
  const operations = Array.from(completedOperations);
  if (operations.some(id => typeof id !== 'string' || !id.trim())) {
    throw new Error('Invalid SDK recipe operation');
  }
  const report = { schemaVersion: 1, engineVersion, buildId, completedOperations: operations, outputType, byteLength };
  if (includeOutput) report.output = output;
  return report;
}

const sdk = await loadSdk();
const analyse = async input => analysisReport(sdk, await sdk.analyse(input));
// Parse locally before signalling that the CLI can start reading its input.
const recipe = workerData ? parseRecipe(workerData) : undefined;
parentPort.once('message', async ({
  command, input, detectionLimitBytes, decodeOptions, includeOutput,
}) => {
  switch (command) {
    case 'analyse':
      parentPort.postMessage(await analyse(input));
      break;
    case 'batch':
      parentPort.postMessage(await batchReport(sdk, input, analyse));
      break;
    case 'detect':
      parentPort.postMessage(await detectionReport(sdk, input, detectionLimitBytes));
      break;
    case 'identify':
      parentPort.postMessage(await identificationReport(sdk, input));
      break;
    case 'auto-decode':
      parentPort.postMessage(await autoDecodeReport(sdk, input, decodeOptions));
      break;
    case 'bake':
      parentPort.postMessage(await bakeReport(sdk, input, recipe, includeOutput));
      break;
    default:
      throw new Error('Invalid worker command');
  }
});
parentPort.postMessage(sdk.capabilities().maxInputLength);
