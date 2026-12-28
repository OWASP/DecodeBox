import type { OperationDef, RecipeStep } from '../engine';
import { INPUT_ENCODINGS, randomId } from '../engine';
import { t } from '../i18n/en';
import { normalizeArgValue } from './recipes';


const VERSION = 1;
const PREFIX = '#s=';

interface SharedStep {
  op: string;
  args?: Record<string, string | number | boolean | null>;
  toggles?: Record<string, string>;
  off?: true;
}

interface SharePayload {
  v: number;
  s: SharedStep[];
  i?: string;
  e?: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function pipe(bytes: BlobPart, stream: CompressionStream | DecompressionStream) {
  const source = new Blob([bytes]).stream();
  const piped = source.pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

export const MAX_SHARE_BYTES = 512 * 1024;

export class ShareTooLargeError extends Error {
  constructor() {
    super(`Share payload exceeds ${MAX_SHARE_BYTES} bytes`);
    this.name = 'ShareTooLargeError';
  }
}

async function inflateBounded(bytes: Uint8Array): Promise<Uint8Array | null> {
  const reader = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(
      new DecompressionStream('deflate-raw') as ReadableWritablePair<Uint8Array, Uint8Array>,
    )
    .getReader();

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_SHARE_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }

  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

interface ShareFinding {
  stepId: RecipeStep['uid'];
  argumentId: RecipeStep['args'][number]['name'];
}

export function reviewShare(
  steps: RecipeStep[],
  operations: OperationDef[],
  findings: ShareFinding[] = [],
) {
  const flagged = new Map<string, Set<string>>();
  for (const { stepId, argumentId } of findings) {
    if (!flagged.has(stepId)) flagged.set(stepId, new Set());
    flagged.get(stepId)!.add(argumentId);
  }

  const definitions = new Map(operations.map((op) => [op.id, op]));
  const review = new Map<string, Set<string>>();
  for (const step of steps) {
    const definition = definitions.get(step.opId);
    const names = new Set<string>();
    for (const arg of step.args) {
      if (typeof arg.value !== 'string' || arg.value === '') continue;
      const original = definition?.args.find((a) => a.name === arg.name);
      if (!original || original.value === arg.value) continue;
      if (original.sensitive || flagged.get(step.uid)?.has(arg.name)) names.add(arg.name);
    }
    if (names.size) review.set(step.uid, names);
  }
  return review;
}

export async function encodeShare(
  steps: RecipeStep[],
  operations: OperationDef[],
  input?: string | { value: string; encoding: string },
  remove?: Map<string, Set<string>>,
): Promise<string> {
  const shared: SharedStep[] = steps.map((step) => {
    const definition = operations.find((op) => op.id === step.opId);
    const entry: SharedStep = { op: step.opId };

    for (const arg of step.args) {
      const original = definition?.args.find((a) => a.name === arg.name);
      const removed = remove?.get(step.uid)?.has(arg.name) || (arg.removedFromShare && arg.value === '');
      if (original && (removed || original.value !== arg.value)) {
        entry.args ??= {};
        entry.args[arg.name] = removed ? null : arg.value;
      }
      if (arg.toggleValue && original?.toggleValue !== arg.toggleValue) {
        if (removed && !original?.toggleValues?.includes(arg.toggleValue)) continue;
        entry.toggles ??= {};
        entry.toggles[arg.name] = arg.toggleValue;
      }
    }

    if (step.disabled) entry.off = true;
    return entry;
  });

  const payload: SharePayload = { v: VERSION, s: shared };
  if (typeof input === 'string') {
    payload.i = input;
  } else if (input) {
    payload.i = input.value;
    payload.e = input.encoding;
  }

  // Same limit as decodeShare, measured in UTF-8 bytes: never build a link it would reject.
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  if (bytes.length > MAX_SHARE_BYTES) throw new ShareTooLargeError();
  const compressed = await pipe(bytes, new CompressionStream('deflate-raw'));
  return PREFIX + toBase64Url(compressed);
}

export interface DecodedShare {
  steps: RecipeStep[];
  input?: string;
  inputEncoding?: string;
  /** Operation id of each step left out because this build does not have it, in recipe order. */
  skipped: string[];
}

export async function decodeShare(
  hash: string,
  operations: OperationDef[],
): Promise<DecodedShare | null> {
  if (!hash.startsWith(PREFIX)) return null;

  let payload: SharePayload;
  try {
    const bytes = fromBase64Url(hash.slice(PREFIX.length));
    const inflated = await inflateBounded(bytes);
    if (!inflated) return null;
    const parsed: unknown = JSON.parse(new TextDecoder().decode(inflated));
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !Array.isArray((parsed as SharePayload).s)
    ) {
      return null;
    }
    payload = parsed as SharePayload;
  } catch {
    return null;
  }

  if (payload.v !== VERSION) return null;

  const steps: RecipeStep[] = [];
  const skipped: string[] = [];
  for (const entry of payload.s) {
    const definition = operations.find((op) => op.id === entry?.op);
    if (!definition) {
      skipped.push(typeof entry?.op === 'string' && entry.op ? entry.op : '?');
      continue;
    }

    steps.push({
      uid: randomId(entry.op),
      opId: entry.op,
      args: definition.args.map((arg) => {
        const toggle = entry.toggles?.[arg.name];
        const value = entry.args?.[arg.name];
        return {
          ...arg,
          ...(value === null && typeof arg.value === 'string' && arg.type !== 'option'
            ? { value: '', hint: t.share.removed, removedFromShare: true }
            : { value: normalizeArgValue(arg, value) }),
          toggleValue: typeof toggle === 'string' ? toggle : arg.toggleValue,
        };
      }),
      disabled: entry.off === true,
    });
  }

  const input = typeof payload.i === 'string' ? payload.i : undefined;
  const inputEncoding = input !== undefined && typeof payload.e === 'string' && INPUT_ENCODINGS.includes(payload.e)
    ? payload.e
    : undefined;
  return { steps, input, inputEncoding, skipped };
}

export function shareUrl(fragment: string): string {
  return `${location.origin}${location.pathname}${fragment}`;
}
