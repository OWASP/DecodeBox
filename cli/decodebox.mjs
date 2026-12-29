#!/usr/bin/env node
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { parseArgs, promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import pkg from './package.json' with { type: 'json' };
import pin from './sdk.json' with { type: 'json' };

const inputLimitMiB = 4;
// The SDK does not expose this limit. The CLI tests probe it on each SDK update.
const detectionLimitKiB = 512;

const operations = new Map([
  ['analyse', 'Analysis'],
  ['detect', 'Detection'],
  ['identify', 'Identification'],
]);

const usage = `Usage: decodebox analyse <file|-> --json [--timeout <seconds>]
       decodebox detect <file|-> --json [--timeout <seconds>]
       decodebox identify <file|-> --json [--timeout <seconds>]`;
const help = `${usage}

Read a file or stdin ("-") up to ${inputLimitMiB} MiB and write one JSON report to stdout.
  analyse  Report findings and indicator counts.
  detect   Rank possible formats by confidence. Main measurements use up to
           ${detectionLimitKiB} KiB from the start. Larger inputs set sampling.inputExceedsLimit.
           Some checks use smaller samples or inspect the original input.
  identify Report possible file signatures, hash formats and structured artefacts.

Options:
  --json               Write the report as JSON (required).
  --timeout <seconds>  Stop processing after 1 to 99999 seconds (default 60).
  --help               Show this help.
  --version            Show the CLI and SDK versions.

Exit codes: 0 report written, 2 usage or input error,
3 SDK, execution, timeout or output failure, 4 truncated report (analyse only).
`;

const sdkErrors = {
  ENOENT: 'DecodeBox SDK is missing. Run npm run build in the cli directory.',
  SDK_INTEGRITY: 'DecodeBox SDK failed its integrity check.',
};

function command() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      timeout: { type: 'string' },
      help: { type: 'boolean' },
      version: { type: 'boolean' },
    },
  });
  if (values.help) return { help: true };
  if (values.version) return { version: true };
  const seconds = values.timeout ?? '60';
  const [name, source] = positionals;
  if (positionals.length === 2 && operations.has(name) && values.json
    && /^[1-9][0-9]{0,4}$/.test(seconds)) {
    return { name, source, seconds: Number(seconds) };
  }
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

  const worker = new Worker(new URL('./worker.mjs', import.meta.url));
  // once rejects on worker errors, including crashes while stdin is still open.
  const stopped = once(worker, 'exit').then(() => {
    throw Object.assign(new Error('Worker exited without a report'), { code: 'WORKER_EXIT' });
  });
  let stream, signal;
  try {
    const [sdkLimit] = await Promise.race([stopped, once(worker, 'message')]);
    if (!Number.isSafeInteger(sdkLimit) || sdkLimit < 1) return fail('Invalid SDK input limit.', 3);
    const limit = Math.min(sdkLimit, inputLimitMiB * 1024 * 1024);
    stream = args.source === '-' ? process.stdin : createReadStream(args.source);
    const input = await Promise.race([stopped, readInput(stream, limit)]);
    if (!input) return fail(`Input exceeds the ${limit} byte limit.`, 2);

    signal = AbortSignal.timeout(args.seconds * 1000);
    worker.postMessage({ command: args.name, input, detectionLimitBytes: detectionLimitKiB * 1024 });
    const [report] = await Promise.race([stopped, once(worker, 'message', { signal })]);
    try {
      await write(JSON.stringify(report) + '\n');
    } catch {
      return fail('Cannot write report.', 3);
    }
    return args.name === 'analyse' && report.truncated ? 4 : 0;
  } catch (error) {
    if (!stream) {
      return fail(sdkErrors[error?.code] ?? 'DecodeBox SDK could not be loaded.', 3, error?.stack);
    }
    if (stream.errored) return fail(`Cannot read input (${stream.errored.code ?? 'unknown error'}).`, 2);
    const operation = operations.get(args.name);
    if (signal?.aborted) return fail(`${operation} timed out after ${args.seconds} s.`, 3);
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
