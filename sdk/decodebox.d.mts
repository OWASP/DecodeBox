type ArgType = "string" | "number" | "boolean" | "option" | "toggleString" | "textarea";
interface OperationArg {
	name: string;
	type: ArgType;
	value: string | number | boolean;
	options?: string[];
	optionLabels?: Record<string, string>;
	toggleValues?: string[];
	toggleValue?: string;
	visibleWhen?: {
		name: string;
		value: string;
	};
	sensitive?: boolean;
	hint?: string;
	min?: number;
	max?: number;
}
export type CodecDirection = "encode" | "decode";
export interface CodecMetadata {
	directions: CodecDirection[];
	directionArgument?: string;
}
export interface OperationDef {
	id: string;
	name: string;
	category: string;
	description: string;
	aliases: string[];
	args: OperationArg[];
	isFlowControl?: boolean;
	codec?: CodecMetadata;
}
interface RecipeStep {
	uid: string;
	opId: string;
	args: (OperationArg & {
		removedFromShare?: boolean;
	})[];
	disabled: boolean;
}
interface Recipe {
	id: string;
	name: string;
	steps: RecipeStep[];
}
interface Evidence {
	label: string;
	detail: string;
	weight: number;
}
interface Candidate {
	id: string;
	format: string;
	confidence: number;
	evidence: Evidence[];
	preview: string;
	steps: RecipeStep[];
}
interface HashMatch {
	name: string;
	confidence: number;
	reason: string;
	context?: string;
	salt?: {
		present: boolean;
		value?: string;
		note: string;
	};
}
interface HashIdentification {
	matches: HashMatch[];
	summary: string;
	oneWay: boolean;
	terminal?: boolean;
}
type TerminusReason = "identified" | "plain" | "remainder" | "tooShort" | "depth" | "budget" | "cycle" | "failed";
interface Terminus {
	reason: TerminusReason;
	note: string;
	complete: boolean;
	identification?: HashIdentification;
}
interface EmbeddedFind {
	format: string;
	offset: number;
	length: number;
	source: string;
	decoded: string;
	preview: string;
	confidence: number;
	steps: RecipeStep[];
}
interface Layer {
	id: string;
	depth: number;
	format: string;
	confidence: number;
	byteLength: number;
	output: string;
	evidence: Evidence[];
	steps: RecipeStep[];
	children: Layer[];
	terminus?: Terminus;
	/** Encoded data found inside this layer rather than wrapped around it. */
	embedded?: EmbeddedFind[];
	/** Other interpretations of this layer; actionable steps start at the original input. */
	alternatives?: Candidate[];
}
type OutputType = "text" | "json" | "bytes" | "image";
export interface BakeResult {
	/** Unique operation IDs in order of their last successful execution. */
	completedOperations: string[];
	output: string;
	outputType: OutputType;
	byteLength: number;
	durationMs: number;
	error?: {
		stepIndex: number;
		message: string;
	};
}
interface AutoDecodeOptions {
	maxDepth: number;
	threshold: number;
	budgetMs: number;
}
type IndicatorKind = "url" | "domain" | "ipv4" | "ipv6" | "email" | "hash" | "path" | "registry" | "command" | "crypto-key" | "mac" | "cve" | "wallet";
interface Indicator {
	kind: IndicatorKind;
	value: string;
	defanged: string;
	depth: number;
	path: string;
}
type Severity = "critical" | "high" | "medium" | "low" | "info";
interface Finding {
	id: string;
	severity: Severity;
	title: string;
	detail: string;
	evidence: string;
	depth: number;
	path: string;
	reference?: string;
}
interface AnalysisNode {
	id: string;
	format: string;
	confidence: number;
	depth: number;
	path: string;
	byteLength: number;
	output: string;
	preview: string;
	steps: RecipeStep[];
	children: AnalysisNode[];
	origin?: {
		label: string;
		offset: number;
	};
}
export interface Analysis {
	root: AnalysisNode;
	nodes: number;
	maxDepth: number;
	indicators: Indicator[];
	findings: Finding[];
	durationMs: number;
	/**
	 * Whether known exploration, indicator, or finding scan work was omitted due to a resource limit.
	 * Reaching maxDepth alone does not imply truncation when no further work is known.
	 * False does not guarantee that every possible embedded payload was examined.
	 */
	truncated: boolean;
}
interface AnalyseOptions {
	maxDepth: number;
	maxNodes: number;
	budgetMs: number;
	threshold: number;
}
type HintKind = "flag" | "decode" | "crack" | "shape" | "identify" | "inspect";
interface Hint {
	id: string;
	kind: HintKind;
	title: string;
	reason: string;
	confidence: number;
	depth: number;
	path: string;
	preview: string;
	steps: RecipeStep[];
}
interface FoundFlag {
	text: string;
	depth: number;
	path: string;
	known: boolean;
}
interface CtfReport {
	flags: FoundFlag[];
	hints: Hint[];
	layers: number;
	truncated: boolean;
	durationMs: number;
}
interface CtfOptions {
	format: string;
	maxDepth: number;
	budgetMs: number;
}
interface Inspection {
	root: Layer;
	analysis: Analysis;
}
interface InspectOptions {
	decode?: Partial<AutoDecodeOptions>;
	analyse?: Partial<AnalyseOptions>;
}
type Compression = "gzip" | "deflate" | "deflate-raw";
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
type Value = OperationArg["value"];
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
export type Arguments = Record<string, Value | {
	value: string;
	format: string;
}>;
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
export declare class DecodeBoxError extends Error {
	readonly code: "INVALID_INPUT" | "UNKNOWN_OPERATION" | "OPERATION_FAILED" | "LIMIT_EXCEEDED";
	/** Identifies SDK errors across runtimes and module boundaries. */
	readonly name = "DecodeBoxError";
	/**
	 * Create an SDK error with a stable code and diagnostic message.
	 * @param code - Failure category for programmatic handling.
	 * @param message - Detail for the person diagnosing the failure.
	 */
	constructor(code: "INVALID_INPUT" | "UNKNOWN_OPERATION" | "OPERATION_FAILED" | "LIMIT_EXCEEDED", message: string);
}
type RecipeInput = readonly (Step | RecipeStep)[] | Pick<Recipe, "steps">;
/** Semantic version of the SDK contract. Its major component identifies the API family. */
export declare const apiVersion = "1.0.0";
/** DecodeBox project version embedded in this SDK. Builds between releases can share this value. */
export declare const engineVersion: string;
/**
 * Identifier of the SDK build, normally the first 12 hex characters of its Git commit.
 * Use it with {@link engineVersion} when reporting a result. Builds without commit metadata
 * can report `unknown`, and an unbundled source import reports `source`.
 */
export declare const buildId: string;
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
export declare const ready: Promise<void>;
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
export declare function capabilities(): {
	runtime: string;
	cryptography: boolean;
	secureRandom: boolean;
	compressionFormats: Compression[];
	charsets: string[];
	maxInputLength: number;
	maxOutputLength: number;
	maxSteps: number;
};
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
export declare function listOperations(): OperationDef[];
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
export declare function getOperation(id: string): OperationDef | null;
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
export declare function bake(input: Input, recipe: RecipeInput): Promise<BakeResult>;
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
export declare function executeOperation(opId: string, input: Input, args?: Arguments): Promise<string>;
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
export declare function detect(input: Input): Promise<Candidate[]>;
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
export declare function autoDecode(input: Input, opts?: Partial<AutoDecodeOptions>): Promise<Layer>;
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
export declare function identify(input: Input): Promise<HashIdentification | null>;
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
export declare function analyse(input: Input, opts?: Partial<AnalyseOptions>): Promise<Analysis>;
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
export declare function inspect(input: Input, opts?: InspectOptions): Promise<Inspection>;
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
export declare function hints(input: Input, opts?: Partial<CtfOptions>): Promise<CtfReport>;
/**
 * Read-only SDK object, available as the default or named ES module export and as
 * `globalThis.DecodeBox` when the classic script loads. Await {@link ready} before executing
 * operations. ES modules can also import the functions individually.
 */
export declare const DecodeBox: Readonly<{
	ready: Promise<void>;
	apiVersion: "1.0.0";
	engineVersion: string;
	buildId: string;
	capabilities: typeof capabilities;
	listOperations: typeof listOperations;
	getOperation: typeof getOperation;
	executeOperation: typeof executeOperation;
	bake: typeof bake;
	detect: typeof detect;
	autoDecode: typeof autoDecode;
	identify: typeof identify;
	analyse: typeof analyse;
	inspect: typeof inspect;
	hints: typeof hints;
}>;

export {
	DecodeBox as default,
};

export {};
