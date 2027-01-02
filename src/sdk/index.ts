import './select';
import * as engine from '../engine/heavy';
import type { AutoDecodeOptions } from '../engine/detection/autoDecode';
import type { AnalyseOptions } from '../engine/analysis/types';
import type { CtfOptions } from '../engine/ctf/types';
import type { InspectOptions } from '../engine/inspect';
import type { OperationArg, Recipe, RecipeStep } from '../engine/types';
import { discoverInverse } from '../engine/core/rewrap';
import { bytesToLatin1 } from '../engine/core/bytes';
import { CHARSET_NAMES } from '../engine/core/charsets';
import { runtime } from '../engine/runtime';
import { MAX_OUTPUT } from '../engine/runtime/limits';
import { version } from '../../package.json';
export type { BakeResult, CodecDirection, CodecMetadata, OperationDef } from '../engine/types';
export type { Analysis } from '../engine/analysis/types';

/**
 * Text or bytes to process.
 *
 * Pass a string for text and a Uint8Array or ArrayBuffer for binary
 * data. For a typed array, only the bytes in the supplied view are read. Each byte becomes
 * one character with the same numeric value (0–255). Decode text encodings explicitly when needed.
 *
 * The input limit is 4,194,304 UTF-16 code units for strings or bytes for binary input.
 * Read {@link capabilities} for the limit in the loaded SDK.
 */
export type Input = string | Uint8Array | ArrayBuffer;
type Value = OperationArg['value'];
/**
 * Operation settings keyed by the exact argument names returned by {@link getOperation}.
 *
 * Omitted keys use their defaults. Supply the declared string, number, or boolean value.
 * For a `toggleString` argument, select its representation with `{ value, format }` using
 * one of the argument's `toggleValues` for `format`.
 *
 * @example
 * ```ts
 * import DecodeBox, { type Arguments } from "./sdk/decodebox.mjs";
 *
 * const args: Arguments = { Radix: 16 };
 * const hex = await DecodeBox.executeOperation("to-base", "255", args); // "ff"
 * ```
 */
export type Arguments = Record<string, Value | { value: string; format: string }>;
/**
 * One instruction in a recipe passed to {@link bake}. Steps run in array order unless a
 * flow-control operation changes the sequence.
 *
 * @example
 * ```ts
 * import DecodeBox, { type Step } from "./sdk/decodebox.mjs";
 *
 * const steps: Step[] = [{ opId: "from-base64" }, { opId: "reverse" }];
 * const result = await DecodeBox.bake("SGVsbG8=", steps);
 * ```
 */
export interface Step {
  /** Exact operation ID from {@link listOperations}. */
  opId: string;
  /** Settings for this operation. Omit to use its defaults. */
  args?: Arguments;
  /** Set to true to skip execution. The SDK still validates the step. */
  disabled?: boolean;
}

/**
 * Result of discovering the inverse of one operation step.
 *
 * `available` means an inverse step can be constructed; it does not guarantee
 * byte-for-byte round-tripping. `requires-context` identifies information that
 * must be supplied separately. `lossy` means the operation discarded information.
 * `unsupported` means DecodeBox has no supported inverse mapping.
 */
export type InverseResult =
  | {
      status: 'available';
      step: Step;
    }
  | {
      status: 'requires-context';
      inverseOpId: string;
      missingContext: readonly string[];
      reason: string;
    }
  | {
      status: 'lossy';
      reason: string;
    }
  | {
      status: 'unsupported';
      reason: string;
    };

/**
 * Error with a machine-readable `code` and a human-readable `message`. ES modules can import
 * the class for an `instanceof` check. With the classic script, inspect `name` and `code`.
 *
 * | Code | When it occurs |
 * | --- | --- |
 * | `INVALID_INPUT` | Input, recipe, argument, or options failed validation. |
 * | `UNKNOWN_OPERATION` | A step names an operation ID outside the catalogue. |
 * | `LIMIT_EXCEEDED` | The SDK input or argument size check failed. |
 * | `OPERATION_FAILED` | An operation failed during {@link executeOperation}. |
 *
 * {@link bake} reports execution failures in its resolved result. Check `result.error` there.
 * Stack-trace helpers inherited from the host's Error class depend on the runtime.
 *
 * @example
 * ```js
 * import DecodeBox, { DecodeBoxError } from "./sdk/decodebox.mjs";
 *
 * try {
 *   await DecodeBox.executeOperation("to-base", "255", { Radix: 1 });
 * } catch (error) {
 *   if (!(error instanceof DecodeBoxError)) throw error;
 *   console.log(error.code); // INVALID_INPUT
 * }
 * ```
 */
export class DecodeBoxError extends Error {
  /** Identifies SDK errors across runtimes and module boundaries. */
  readonly name = 'DecodeBoxError';
  /**
   * Create an SDK error with a stable code and diagnostic message.
   * @param code - Failure category for programmatic handling.
   * @param message - Detail for the person diagnosing the failure.
   */
  constructor(
    readonly code: 'INVALID_INPUT' | 'UNKNOWN_OPERATION' | 'OPERATION_FAILED' | 'LIMIT_EXCEEDED',
    message: string,
  ) {
    super(message);
  }
}

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);

const getTypedArrayTag = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag,
)!.get!;

const getTypedArrayBuffer = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer',
)!.get!;

const getTypedArrayByteOffset = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset',
)!.get!;

const getTypedArrayByteLength = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength',
)!.get!;

const getArrayBufferByteLength = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength',
)!.get!;

const getArrayBufferDetached = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached',
)?.get;

function isDetachedBuffer(buffer: ArrayBufferLike): boolean {
  if (getArrayBufferDetached) {
    try {
      return Boolean(getArrayBufferDetached.call(buffer));
    } catch {
      // Not a plain ArrayBuffer (e.g. SharedArrayBuffer).
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

const MAX_INPUT = 4 * 1024 * 1024;
const MAX_STEPS = 128;
const bad = (message: string): never => {
  throw new DecodeBoxError('INVALID_INPUT', message);
};
function checkLength(size: number, limit: number) {
  if (size > limit)
    throw new DecodeBoxError('LIMIT_EXCEEDED', 'Value exceeds limit of ' + limit + '.');
}
function inputOf(value: Input) {
  if (typeof value === 'string') {
    checkLength(value.length, MAX_INPUT);
    return value;
  }

  let typedArrayTag: string | undefined;

  try {
    typedArrayTag = getTypedArrayTag.call(value);
  } catch {
    // Not a valid typed array.
  }

  const isUint8Array = typedArrayTag === 'Uint8Array';

  let arrayBufferByteLength: number | undefined;

  try {
    arrayBufferByteLength = getArrayBufferByteLength.call(value);
  } catch {
    // Not an ArrayBuffer.
  }

  const isArrayBuffer = arrayBufferByteLength !== undefined;

  if (!isUint8Array && !isArrayBuffer)
    return bad('Expected a string, Uint8Array or ArrayBuffer.');

  if (isUint8Array) {
    const buffer = getTypedArrayBuffer.call(value) as ArrayBufferLike;
    if (isDetachedBuffer(buffer)) return bad('Buffer is detached.');
    const offset = getTypedArrayByteOffset.call(value) as number;
    const size = getTypedArrayByteLength.call(value) as number;
    checkLength(size, MAX_INPUT);
    return bytesToLatin1(new Uint8Array(buffer, offset, size));
  }

  if (isDetachedBuffer(value as ArrayBuffer)) return bad('Buffer is detached.');
  const size = arrayBufferByteLength!;
  checkLength(size, MAX_INPUT);
  return bytesToLatin1(new Uint8Array(value as ArrayBuffer));
}
const fnToString = Function.prototype.toString;

function record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto === null || proto === Object.prototype) return true;
  if (Object.getPrototypeOf(proto) !== null) return false;
  const ctor = Object.getOwnPropertyDescriptor(proto, 'constructor')?.value;
  if (typeof ctor !== 'function' || ctor.prototype !== proto) return false;
  try {
    return /^function Object\(\)\s*\{\s*\[native code\]\s*\}$/.test(fnToString.call(ctor));
  } catch {
    return false;
  }
}
type RecipeInput = readonly (Step | RecipeStep)[] | Pick<Recipe, 'steps'>;

function argumentValues(args: Arguments | OperationArg[] | undefined, maxArgs: number): Arguments {
  if (args === undefined) return {};
  if (!Array.isArray(args)) {
    if (!record(args)) return bad('Expected an argument map.');
    return args;
  }
  if (args.length > maxArgs) return bad('Too many recipe arguments.');
  const result: Arguments = Object.create(null);
  for (const item of args) {
    if (!record(item) || typeof item.name !== 'string' || Object.hasOwn(result, item.name)) {
      return bad('Invalid or duplicate recipe argument.');
    }
    result[item.name] =
      item.toggleValue === undefined
        ? item.value
        : { value: String(item.value), format: item.toggleValue };
  }
  return result;
}

function prepare(step: Step | RecipeStep, i: number): RecipeStep {
  if (!record(step) || typeof step.opId !== 'string') return bad('Expected a step with an opId.');
  const op = engine.getOperation(step.opId);
  if (!op) throw new DecodeBoxError('UNKNOWN_OPERATION', 'Unknown operation: ' + step.opId);
  if (step.disabled !== undefined && typeof step.disabled !== 'boolean')
    return bad('disabled must be boolean.');
  const values = argumentValues(step.args, op.args.length);
  if (!record(values) || Object.keys(values).some((key) => !op.args.some((a) => a.name === key)))
    return bad('Unknown or invalid arguments for ' + op.id);
  const args = op.args.map((a) => {
    if (!Object.hasOwn(values, a.name)) return { ...a };
    const raw = values[a.name];
    const v = record(raw) ? raw.value : raw;
    if (typeof v !== typeof a.value || v === undefined) return bad('Invalid type for ' + a.name);
    if (typeof v === 'string') checkLength(v.length, MAX_INPUT);
    if (
      typeof v === 'number' &&
      (!Number.isFinite(v) || v < (a.min ?? -Infinity) || v > (a.max ?? Infinity))
    )
      return bad('Out of range: ' + a.name);
    if (a.options && !a.options.includes(String(v))) return bad('Invalid option for ' + a.name);
    if (record(raw) && (a.type !== 'toggleString' || !a.toggleValues?.includes(raw.format)))
      return bad('Invalid format for ' + a.name);
    return { ...a, value: v as Value, ...(record(raw) ? { toggleValue: raw.format } : {}) };
  });
  return { uid: String(i), opId: op.id, disabled: step.disabled ?? false, args };
}
function options<T>(value: T | undefined, bounds: Record<string, number | string>): T | undefined {
  if (value === undefined) return undefined;
  if (!record(value)) return bad('Expected an options object.');
  for (const [k, v] of Object.entries(value)) {
    const max = bounds[k];
    if (!Object.hasOwn(bounds, k)) return bad('Unknown option: ' + k);
    if (typeof max === 'string') {
      if (typeof v !== 'string' || v.length > 256) return bad('Invalid option: ' + k);
    } else if (
      typeof v !== 'number' ||
      !Number.isFinite(v) ||
      v < 0 ||
      v > max! ||
      (k !== 'threshold' && !Number.isSafeInteger(v))
    )
      return bad('Out of range: ' + k);
  }
  return value;
}
const decodeBounds = { maxDepth: 64, budgetMs: 60000, threshold: 1 };
const analysisBounds = { ...decodeBounds, maxNodes: 1024 };
declare const __SDK_BUILD_ID__: string | undefined;

/** Semantic version of the SDK contract. Its major component identifies the API family. */
export const apiVersion = '1.0.0';
/** DecodeBox project version embedded in this SDK. Builds between releases can share this value. */
export const engineVersion = version;
/**
 * Identifier of the SDK build, normally the first 12 hex characters of its Git commit.
 * Use it with {@link engineVersion} when reporting a result. Builds without commit metadata
 * can report `unknown`, and an unbundled source import reports `source`.
 */
export const buildId: string =
  typeof __SDK_BUILD_ID__ === 'string' ? __SDK_BUILD_ID__ : 'source';
/**
 * Resolves with no value when the SDK is ready for calls. Await it after loading the classic
 * script or importing the ES module.
 *
 * @example
 * ```js
 * await DecodeBox.ready;
 * const version = DecodeBox.apiVersion;
 * ```
 */
export const ready: Promise<void> = Promise.resolve();
/**
 * Read the current runtime's supported services and processing limits before choosing operations.
 *
 * @returns A snapshot with the runtime name, `cryptography` (the provider has a crypto API),
 * `secureRandom` (secure randomness available), `compressionFormats`, and supported `charsets`.
 * Use `maxInputLength` for UTF-16 code units or input bytes, `maxOutputLength` for the output
 * processing limit in bytes, and `maxSteps` for the largest accepted recipe.
 * @example
 * ```js
 * const { runtime, compressionFormats } = DecodeBox.capabilities();
 * console.log(runtime, compressionFormats.includes("gzip"));
 * ```
 * @category Runtime and catalogue
 */
export function capabilities() {
  return {
    runtime: runtime.name,
    cryptography: !!runtime.subtle,
    secureRandom: runtime.secureRandom,
    compressionFormats: runtime.compressionFormats(),
    charsets: [...CHARSET_NAMES],
    maxInputLength: MAX_INPUT,
    maxOutputLength: MAX_OUTPUT,
    maxSteps: MAX_STEPS,
  };
}
/**
 * List the available operations to build a picker or search by name, alias, or category.
 *
 * @returns Detached definitions with `id`, display `name`, `category`, `description`, `aliases`,
 * and argument definitions in `args`. Flow-control operations can also have `isFlowControl`.
 * Codec operations can include an optional `codec` object with `directions` (`'encode'` and/or
 * `'decode'`) and, when an argument selects the direction, an optional `directionArgument`
 * (some codecs omit `directionArgument`).
 * Pass the selected `id` to {@link getOperation}, {@link executeOperation}, or a recipe step.
 * @example
 * ```js
 * const formats = DecodeBox.listOperations().filter(op => op.id.includes("base64"));
 * console.log(formats.map(op => op.name));
 * ```
 * @category Runtime and catalogue
 */
export function listOperations() {
  return engine.publicDefinitions();
}
/**
 * Look up one operation to inspect its argument names, defaults, and allowed settings.
 *
 * @param id - Exact, case-sensitive operation ID, such as `to-base`. For an alias or display
 * name, search the definitions from {@link listOperations} first.
 * @returns A detached definition, or `null` for an unknown ID. Each argument has a `name`, `type`,
 * and default `value`. It can also specify options, numeric bounds, or toggle formats. Codec
 * operations can include an optional `codec` object with `directions` and an optional
 * `directionArgument` (omitted by single-mode codecs).
 * @example
 * ```js
 * const op = DecodeBox.getOperation("to-base");
 * console.log(op?.args.find(arg => arg.name === "Radix")?.value); // 36
 * ```
 * @category Runtime and catalogue
 */
export function getOperation(id: string) {
  const op = engine.getOperation(id);
  return op ? engine.publicDefinition(op) : null;
}

/**
 * Discover the inverse of one operation step without executing it.
 *
 * @param step - A single operation step. Its operation ID and arguments are validated.
 * @returns Whether an inverse can be constructed, requires additional context,
 * is lossy, or is unsupported.
 * @throws {@link DecodeBoxError} with `UNKNOWN_OPERATION` for an unknown operation,
 * or `INVALID_INPUT` for invalid step arguments.
 * @example
 * ```js
 * const result = DecodeBox.getInverse({ opId: "rot13", args: { Amount: 5 } });
 * if (result.status === "available") {
 *   console.log(result.step.args?.Amount); // 21
 * }
 * ```
 * @category Operations and recipes
 */
export function getInverse(step: Step): InverseResult {
  const prepared = prepare(step, 0);
  const result = discoverInverse(prepared, engine.publicDefinitions());

  if (result.status !== 'available') return result;

  const target = engine.getOperation(result.step.opId);
  const args = argumentValues(result.step.args, target?.args.length ?? result.step.args.length);

  return {
    status: 'available',
    step: {
      opId: result.step.opId,
      args,
    },
  };
}
/**
 * Run a recipe when you need multiple steps, execution metadata, or the index of a failed step.
 *
 * @param input - Text or binary {@link Input} for the first step.
 * @param recipe - An array of up to 128 steps, or an object containing a `steps` array.
 * Use {@link Step} objects or reuse the steps supplied by a detection candidate.
 * @returns A result with `output`, `outputType`, `byteLength`, `durationMs`, and
 * `completedOperations` (unique IDs in order of last successful execution). Output is a string,
 * classified as `text`, `json`, `bytes`, or `image` by `outputType`. A failure during
 * execution resolves with an empty output and `error.stepIndex` (zero-based) and `error.message`.
 * @throws {@link DecodeBoxError} with `INVALID_INPUT` for an invalid recipe or input (including
 * too many steps), `UNKNOWN_OPERATION` for an unknown ID, or `LIMIT_EXCEEDED` for oversized
 * input or argument data.
 * @example
 * ```js
 * const result = await DecodeBox.bake("SGVsbG8=", [{ opId: "from-base64" }, { opId: "reverse" }]);
 * if (result.error) throw new Error(result.error.message);
 * console.log(result.output); // olleH
 * ```
 * @category Operations and recipes
 */
export async function bake(input: Input, recipe: RecipeInput) {
  const steps = Array.isArray(recipe) ? recipe : (recipe as Pick<Recipe, 'steps'> | null)?.steps;
  if (!Array.isArray(steps) || steps.length > MAX_STEPS)
    return bad('Expected an array of at most 128 recipe steps.');
  const value = inputOf(input);
  let argumentLength = 0;
  const prepared = Array.from(steps, (step, i) => {
    const checked = prepare(step, i);
    for (const arg of checked.args) {
      if (typeof arg.value === 'string') argumentLength += arg.value.length;
    }
    checkLength(argumentLength, MAX_INPUT);
    return checked;
  });
  return engine.bake(value, { id: 'sdk', name: 'SDK', steps: prepared }, typeof input === 'string');
}
/**
 * Run a single operation by ID when you need its output string.
 *
 * @param opId - Exact ID from {@link listOperations}, for example `from-base64`.
 * @param input - Text or binary {@link Input} to transform.
 * @param args - Optional {@link Arguments} keyed by the operation's declared argument names.
 * @returns The resulting string. Use {@link bake} for output type, size, timing, or step details.
 * @throws {@link DecodeBoxError} with `UNKNOWN_OPERATION` for an unknown ID, `INVALID_INPUT`
 * for invalid input or settings, `LIMIT_EXCEEDED` for oversized input or argument data, or
 * `OPERATION_FAILED` when the selected operation fails during execution.
 * @example
 * ```js
 * const hex = await DecodeBox.executeOperation("to-base", "255", { Radix: 16 });
 * console.log(hex); // ff
 * ```
 * @category Operations and recipes
 */
export async function executeOperation(
  opId: string,
  input: Input,
  args?: Arguments,
): Promise<string> {
  const result = await bake(input, [{ opId, args }]);
  if (result.error) throw new DecodeBoxError('OPERATION_FAILED', result.error.message);
  return result.output;
}
/**
 * Rank possible formats for a single input. Use this when you want to review the evidence and
 * choose a decoding step yourself.
 *
 * @param input - Text or binary {@link Input} in an unknown format.
 * @returns Candidates in descending confidence order, or an empty array when none match. Each
 * has an `id`, `format`, confidence score, decoded `preview`, and `evidence` entries with
 * `label`, `detail`, and `weight`. Pass a candidate's `steps` to {@link bake} to get full output.
 * @throws {@link DecodeBoxError} for unsupported input (`INVALID_INPUT`) or oversized input
 * (`LIMIT_EXCEEDED`).
 * @example
 * ```js
 * const input = "SGVsbG8sIHdvcmxkIQ==";
 * const match = (await DecodeBox.detect(input)).find(item => item.format === "Base64");
 * if (match) console.log((await DecodeBox.bake(input, match.steps)).output); // Hello, world!
 * ```
 * @category Detection and analysis
 */
export async function detect(input: Input) {
  return engine.detect(inputOf(input), typeof input === 'string');
}
/**
 * Follow likely encodings automatically. Use the returned layers to trace how a value was decoded.
 *
 * @param input - Text or binary {@link Input} to unwrap.
 * @param opts - Optional `maxDepth` (integer 0–64, default 64), `threshold` (0–1, default 0.55),
 * and `budgetMs` (integer 0–60000, default 10000). A zero depth still permits one decoding step.
 * @returns The root layer with the original input at depth zero. Follow `children` for decoded
 * layers, their `output`, `confidence`, `evidence`, and the `steps` from the root. A leaf's
 * `terminus` explains why decoding stopped. A layer can also contain `embedded` matches.
 * @throws {@link DecodeBoxError} for invalid input or options (`INVALID_INPUT`) or oversized
 * input (`LIMIT_EXCEEDED`).
 * @example
 * ```js
 * const root = await DecodeBox.autoDecode("SGVsbG8sIHdvcmxkIQ==", { maxDepth: 2 });
 * console.log(root.children[0]?.output); // Hello, world!
 * ```
 * @category Detection and analysis
 */
export async function autoDecode(input: Input, opts?: Partial<AutoDecodeOptions>) {
  return engine.autoDecode(inputOf(input), options(opts, decodeBounds), typeof input === 'string');
}
/**
 * Recognize hash patterns, structured artefacts, or file signatures. Use this when you need
 * a likely identity and the reason for the match.
 *
 * @param input - Text or binary {@link Input}. For file signatures, pass the bytes directly.
 * @returns A report with ranked `matches`, a `summary`, a `oneWay` flag, and an optional
 * `terminal` flag, or `null` when nothing matches. Each match has a `name`, `confidence`, and
 * `reason`. A hash pattern can match several algorithms.
 * @throws {@link DecodeBoxError} for unsupported input (`INVALID_INPUT`) or oversized input
 * (`LIMIT_EXCEEDED`).
 * @example
 * ```js
 * const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
 * const report = await DecodeBox.identify(png);
 * console.log(report?.matches[0]?.name); // PNG image
 * ```
 * @category Detection and analysis
 */
export async function identify(input: Input) {
  return engine.identify(inputOf(input));
}
/**
 * Explore decoded and embedded content for indicators and security findings with source paths.
 *
 * @param input - Text or binary {@link Input} to examine.
 * @param opts - Optional integer `maxDepth` (0–64, default 64), `maxNodes` (0–1024, default 128),
 * and `budgetMs` (0–60000, default 10000), plus `threshold` (0–1, default 0.5).
 * @returns A report with the `root` analysis tree, node count (`nodes`), deepest visited level
 * (`maxDepth`), and `durationMs`. Indicators include a value and defanged form. Findings include
 * severity and evidence. Both carry a path and depth.
 * `truncated` is true when a resource limit skips known exploration work or when any layer
 * exceeds the scan limit for findings or indicators. Reaching `maxDepth` alone does not imply
 * truncation when no further work is known. A false value does not guarantee that every
 * possible embedded payload was examined.
 * @throws {@link DecodeBoxError} for invalid input or options (`INVALID_INPUT`) or oversized
 * input (`LIMIT_EXCEEDED`).
 * @example
 * ```js
 * const report = await DecodeBox.analyse("Visit https://example.org/help", { maxNodes: 16 });
 * const url = report.indicators.find(item => item.kind === "url");
 * console.log(url?.defanged); // hxxps[://]example[.]org/help
 * ```
 * @category Detection and analysis
 */
export async function analyse(input: Input, opts?: Partial<AnalyseOptions>) {
  return engine.analyse(inputOf(input), options(opts, analysisBounds));
}
/**
 * Get the decoding chain and analysis report together. Use this when your application shows both
 * views of the same input so the analysis can reuse the decoded chain.
 *
 * @param input - Text or binary {@link Input} to inspect.
 * @param opts - Optional `decode` settings from {@link autoDecode} and `analyse` settings from
 * {@link analyse}, each with that method's bounds and defaults.
 * @returns An object with `root` (the decoding layer tree) and `analysis` (the report with its
 * own root, indicators, findings, and truncation status).
 * @throws {@link DecodeBoxError} for invalid input, option keys, or values (`INVALID_INPUT`),
 * or oversized input (`LIMIT_EXCEEDED`).
 * @example
 * ```js
 * const view = await DecodeBox.inspect("SGVsbG8sIHdvcmxkIQ==", {
 *   decode: { maxDepth: 2 }, analyse: { maxNodes: 16 },
 * });
 * console.log(view.root.children[0]?.output, view.analysis.nodes); // Hello, world! 2
 * ```
 * @category Detection and analysis
 */
export async function inspect(input: Input, opts: InspectOptions = {}) {
  if (!record(opts) || Object.keys(opts).some((k) => k !== 'decode' && k !== 'analyse'))
    return bad('Invalid inspection options.');
  return engine.inspect(inputOf(input), {
    decode: options((opts as InspectOptions).decode, decodeBounds),
    analyse: options((opts as InspectOptions).analyse, analysisBounds),
  });
}
/**
 * Find flag-shaped strings and rank possible next steps for a capture-the-flag sample.
 *
 * @param input - Text or binary {@link Input} to examine across decoded layers.
 * @param opts - Optional `format` (flag prefix such as `flag`, up to 256 code units),
 * `maxDepth` (integer 0–64, default 64), and `budgetMs` (integer 0–60000, default 10000).
 * @returns A report with `flags` (text, depth, path, and whether the prefix is known), ranked
 * `hints` (title, reason, confidence, path, and steps), layer count, duration in milliseconds,
 * and `truncated` when the search or hint list was cut short. The arrays can be empty.
 * @throws {@link DecodeBoxError} for invalid input or options (`INVALID_INPUT`) or oversized
 * input (`LIMIT_EXCEEDED`).
 * @example
 * ```js
 * const report = await DecodeBox.hints("ZmxhZ3tkZW1vfQ==", { format: "flag" });
 * console.log(report.flags[0]?.text); // flag{demo}
 * ```
 * @category Detection and analysis
 */
export async function hints(input: Input, opts?: Partial<CtfOptions>) {
  return engine.ctfHints(
    inputOf(input),
    options(opts, { maxDepth: 64, budgetMs: 60000, format: '' }),
  );
}

/**
 * Read-only SDK object, available as the default or named ES module export and as
 * `globalThis.DecodeBox` when the classic script loads. Await {@link ready} before executing
 * operations. ES modules can also import the functions individually.
 */
export const DecodeBox = Object.freeze({
  ready,
  apiVersion,
  engineVersion,
  buildId,
  capabilities,
  listOperations,
  getOperation,
  getInverse,
  executeOperation,
  bake,
  detect,
  autoDecode,
  identify,
  analyse,
  inspect,
  hints,
});
export default DecodeBox;
