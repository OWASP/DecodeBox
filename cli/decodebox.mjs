#!/usr/bin/env node
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { parseArgs, promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import pkg from './package.json' with { type: 'json' };
import pin from './sdk.json' with { type: 'json' };

const usage = 'Usage: decodebox analyse <file|-> --json [--timeout <seconds>]';
const help = `${usage}

Analyse a file, or stdin with "-", and write one JSON report to stdout.

Options:
  --json               Write the report as JSON (required).
  --timeout <seconds>  Stop analysis after 1 to 99999 seconds (default 60).
  --help               Show this help.
  --version            Show the CLI and SDK versions.

Exit codes: 0 report written, 2 usage or input error,
3 SDK, analysis, timeout or output failure, 4 report written but truncated.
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
  if (positionals.length === 2 && positionals[0] === 'analyse' && values.json
    && /^[1-9][0-9]{0,4}$/.test(seconds)) {
    return { source: positionals[1], seconds: Number(seconds) };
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

  const worker = new Worker(new URL('./analyse-worker.mjs', import.meta.url));
  // once rejects on worker errors, including crashes while stdin is still open.
  const stopped = once(worker, 'exit').then(() => {
    throw Object.assign(new Error('Worker exited without a report'), { code: 'WORKER_EXIT' });
  });
  let stream;
  try {
    const [limit] = await Promise.race([stopped, once(worker, 'message')]);
    stream = args.source === '-' ? process.stdin : createReadStream(args.source);
    const input = await Promise.race([stopped, readInput(stream, limit)]);
    if (!input) return fail(`Input exceeds the ${limit} byte limit.`, 2);

    const signal = AbortSignal.timeout(args.seconds * 1000);
    worker.postMessage(input);
    const [report] = await Promise.race([stopped, once(worker, 'message', { signal })]);
    try {
      await write(JSON.stringify(report) + '\n');
    } catch {
      return fail('Cannot write report.', 3);
    }
    return report.truncated ? 4 : 0;
  } catch (error) {
    if (!stream) {
      return fail(sdkErrors[error?.code] ?? 'DecodeBox SDK could not be loaded.', 3, error?.stack);
    }
    if (stream.errored) return fail(`Cannot read input (${stream.errored.code ?? 'unknown error'}).`, 2);
    if (error?.name === 'AbortError') return fail(`Analysis timed out after ${args.seconds} s.`, 3);
    return fail(`Analysis failed${error?.code ? ` (${error.code})` : ''}.`, 3, error?.stack);
  } finally {
    stream?.destroy();
    await worker.terminate();
  }
}

// Write errors are handled where the report is written.
process.stdout.on('error', () => {});
process.exitCode = await main().catch(error => fail('Unexpected error.', 3, error?.stack));
