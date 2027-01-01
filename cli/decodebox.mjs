#!/usr/bin/env node
import { once } from 'node:events';
import { constants, createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { parseArgs, promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import pkg from './package.json' with { type: 'json' };
import pin from './sdk.json' with { type: 'json' };

const inputLimitMiB = 4;
// The SDK does not expose this limit. The CLI tests probe it on each SDK update.
const detectionLimitKiB = 512;

const operations = new Map([
  ['analyse', 'Analysis'],
  ['batch', 'Batch analysis'],
  ['detect', 'Detection'],
  ['identify', 'Identification'],
  ['auto-decode', 'Automatic decoding'],
  ['bake', 'Recipe execution'],
]);

const usage = `Usage: decodebox analyse <file|-> --json [--timeout <seconds>]
       decodebox batch <directory> --json [--recursive] [--max-files <count>] [--timeout <seconds>]
       decodebox detect <file|-> --json [--timeout <seconds>]
       decodebox identify <file|-> --json [--timeout <seconds>]
       decodebox auto-decode <file|-> --json [--max-depth <steps>] [--budget-ms <ms>] [--timeout <seconds>]
       decodebox bake <file|-> --recipe <file> --json [--include-output] [--timeout <seconds>]`;
const help = `${usage}

Read a file or stdin ("-") up to ${inputLimitMiB} MiB and write one JSON report to stdout.
  analyse  Report findings and indicator counts.
  batch    Analyse regular files in a directory, skipping symlinks.
  detect   Rank possible formats by confidence. Main measurements use up to
           ${detectionLimitKiB} KiB from the start. Larger inputs set sampling.inputExceedsLimit.
           Some checks use smaller samples or inspect the original input.
  identify Report possible file signatures, hash formats and structured artefacts.
  auto-decode Report decoding steps and why decoding stopped.
  bake     Run a recipe and report the completed operations and output metadata.

Options:
  --json               Write the report as JSON (required).
  --timeout <seconds>  Stop processing after 1 to 99999 seconds (default 60).
  --recursive          Include subdirectories (batch only).
  --max-files <count>  Attempt 1 to 1000 files (batch only, default 100).
  --max-depth <steps>  Auto-decode depth, 0 to 64 (default 64, 0 permits one step).
  --budget-ms <ms>     Auto-decode SDK time budget, 0 to 60000 ms (default 10000).
  --recipe <file>      Read a UTF-8 JSON recipe file up to ${inputLimitMiB} MiB (bake only).
  --include-output     Include the final SDK output string (bake only).
  --help               Show this help.
  --version            Show the CLI and SDK versions.

Exit codes: 0 report written, 2 usage or input error,
3 SDK, execution, timeout or output failure, 4 incomplete report (analyse or batch).
`;

const sdkErrors = {
  ENOENT: 'DecodeBox SDK is missing. Run npm run build in the cli directory.',
  SDK_INTEGRITY: 'DecodeBox SDK failed its integrity check.',
};
const recipeErrors = new Map([
  ['INVALID_RECIPE_JSON', 'Recipe must be valid UTF-8 JSON.'],
  ['INVALID_INPUT', 'Invalid recipe.'],
  ['UNKNOWN_OPERATION', 'Recipe contains an unknown operation.'],
  ['LIMIT_EXCEEDED', 'Recipe exceeds an SDK limit.'],
]);

function command() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      recursive: { type: 'boolean' },
      'max-files': { type: 'string' },
      timeout: { type: 'string' },
      'max-depth': { type: 'string' },
      'budget-ms': { type: 'string' },
      recipe: { type: 'string' },
      'include-output': { type: 'boolean' },
      help: { type: 'boolean' },
      version: { type: 'boolean' },
    },
  });
  if (values.help) return { help: true };
  if (values.version) return { version: true };
  const seconds = values.timeout ?? '60';
  const [name, source] = positionals;
  if (positionals.length !== 2 || !operations.has(name) || !values.json
    || !/^[1-9][0-9]{0,4}$/.test(seconds)) return;

  const args = { name, source, seconds: Number(seconds) };
  const { 'max-depth': depth, 'budget-ms': budget, recipe, 'include-output': includeOutput } = values;
  if (name !== 'auto-decode' && (depth !== undefined || budget !== undefined)) return;
  if (name !== 'batch' && (values.recursive || values['max-files'] !== undefined)) return;
  if (name === 'bake') {
    if (recipe && recipe !== '-') return { ...args, recipePath: recipe, includeOutput };
    return;
  }
  if (recipe !== undefined || includeOutput !== undefined) return;
  if (name === 'batch') {
    const count = values['max-files'] ?? '100';
    if (!source || source === '-' || !/^[1-9][0-9]{0,3}$/.test(count) || Number(count) > 1000) return;
    return { ...args, batch: { source, recursive: values.recursive, maxFiles: Number(count) } };
  }
  if (name !== 'auto-decode') return args;

  const maxDepth = depth ?? '64';
  const budgetMs = budget ?? '10000';
  const whole = /^(?:0|[1-9][0-9]{0,4})$/;
  if (!whole.test(maxDepth) || Number(maxDepth) > 64
    || !whole.test(budgetMs) || Number(budgetMs) > 60000) return;
  return { ...args, decodeOptions: { maxDepth: Number(maxDepth), budgetMs: Number(budgetMs) } };
}

async function readInput(stream, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) return;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function readRecipe(path) {
  const limit = inputLimitMiB * 1024 * 1024;
  let file, bytes;
  try {
    // Avoid waiting for a writer if the recipe path points to a named pipe.
    file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
    if (!(await file.stat()).isFile()) return { error: 'Recipe must be a regular file.' };
    bytes = await readInput(file.createReadStream({ autoClose: false }), limit);
  } catch {
    return { error: 'Cannot read recipe file.' };
  } finally {
    await file?.close();
  }
  if (!bytes) return { error: `Recipe exceeds the ${limit} byte limit.` };
  return { bytes };
}

const write = promisify(process.stdout.write.bind(process.stdout));

function fail(message, code, stack) {
  console.error(message);
  if (stack && process.env.DECODEBOX_DEBUG === '1') console.error(stack);
  return code;
}

async function main() {
  let args;
  try {
    args = command();
  } catch {
    // Do not echo unknown arguments, which may contain sensitive data.
  }
  if (args?.help) return write(help).then(() => 0);
  if (args?.version) {
    const version = `decodebox-cli ${pkg.version} (SDK ${pin.engineVersion}, build ${
      pin.sourceCommit.slice(0, 12)})\n`;
    return write(version).then(() => 0);
  }
  if (!args) return fail(usage, 2);

  let recipeBytes;
  if (args.recipePath) {
    const read = await readRecipe(args.recipePath);
    if (read.error) return fail(read.error, 2);
    recipeBytes = read.bytes;
  }

  const worker = new Worker(new URL('./worker.mjs', import.meta.url), { workerData: recipeBytes });
  // once rejects on worker errors, including crashes while stdin is still open.
  const stopped = once(worker, 'exit').then(() => {
    throw Object.assign(new Error('Worker exited without a report'), { code: 'WORKER_EXIT' });
  });
  let stream, signal;
  try {
    const [sdkLimit] = await Promise.race([stopped, once(worker, 'message')]);
    if (!Number.isSafeInteger(sdkLimit) || sdkLimit < 1) return fail('Invalid SDK input limit.', 3);
    const limit = Math.min(sdkLimit, inputLimitMiB * 1024 * 1024);
    let input;
    if (args.batch) {
      input = { ...args.batch, limit };
    } else {
      stream = args.source === '-' ? process.stdin : createReadStream(args.source);
      input = await Promise.race([stopped, readInput(stream, limit)]);
      if (!input) return fail(`Input exceeds the ${limit} byte limit.`, 2);
    }

    signal = AbortSignal.timeout(args.seconds * 1000);
    worker.postMessage({
      command: args.name, input, detectionLimitBytes: detectionLimitKiB * 1024,
      decodeOptions: args.decodeOptions, includeOutput: args.includeOutput,
    });
    const [report] = await Promise.race([stopped, once(worker, 'message', { signal })]);
    try {
      await write(JSON.stringify(report) + '\n');
    } catch {
      return fail('Cannot write report.', 3);
    }
    if (args.batch) {
      return report.truncated || report.summary.failed || report.files.some(file => file.truncated) ? 4 : 0;
    }
    return args.name === 'analyse' && report.truncated ? 4 : 0;
  } catch (error) {
    if (stream?.errored) return fail(`Cannot read input (${stream.errored.code ?? 'unknown error'}).`, 2);
    const operation = operations.get(args.name);
    if (signal?.aborted) return fail(`${operation} timed out after ${args.seconds} s.`, 3);
    if (args.name === 'bake') {
      const diagnostic = recipeErrors.get(error?.code);
      if (diagnostic) return fail(diagnostic, 2);
      if (error?.code === 'BAKE_STEP_FAILED' && Number.isSafeInteger(error.stepIndex)
        && error.stepIndex >= 0) {
        return fail(`Recipe failed at step index ${error.stepIndex}.`, 3);
      }
    }
    if (args.batch && error?.code === 'BATCH_INPUT') return fail('Cannot scan batch directory.', 2);
    if (args.batch && error?.code === 'BATCH_SCAN_LIMIT') return fail('Batch scan limit exceeded.', 2);
    if (!signal && !stream) {
      return fail(sdkErrors[error?.code] ?? 'DecodeBox SDK could not be loaded.', 3, error?.stack);
    }
    // Preserve analysis diagnostics. Newer commands report only the worker exit code.
    const code = args.name === 'analyse' || error?.code === 'WORKER_EXIT' ? error?.code : null;
    return fail(`${operation} failed${code ? ` (${code})` : ''}.`, 3, error?.stack);
  } finally {
    stream?.destroy();
    await worker.terminate();
  }
}

// Write errors are handled where the report is written.
process.stdout.on('error', () => {});
process.exitCode = await main().catch(error => fail('Unexpected error.', 3, error?.stack));
