import type { EmbeddedFind, RecipeStep } from '../types';
import { getOperation } from '../operations';
import { asBytes, byteLength, previewText } from '../core/bytes';
import { matchSignature } from '../core/signatures';
import { utf16leRatio } from '../operations/dataFormat';
import { containsMarker, isCleanText } from './readability';
import { stepById } from './steps';

/*
 * Encoded data is rarely handed over on its own. It arrives glued to a prefix,
 * sitting in a log line, or as one field of something larger — `testbTRzaA==`
 * is four characters of text followed by Base64 for `m4sh`, and a detector
 * that only ever looks at the whole input sees nothing but noise.
 *
 * Finding the encoded part is harder than it sounds, because the prefix is
 * usually made of characters the encoding would accept. `test` is four legal
 * Base64 characters, so the run of Base64-looking text starts at the very
 * beginning of the input and decoding it from there gives rubbish.
 *
 * What rescues it is the group size. Base64 encodes in groups of four, so the
 * real payload can only start at an offset that leaves a whole number of
 * groups before the end. That is a handful of offsets to try rather than all
 * of them, and the one that decodes to valid UTF-8 text is the answer. The
 * same argument works for hex in groups of two.
 */

export type Embedded = EmbeddedFind;

export interface Kind {
  format: string;
  opId: string;
  args?: Record<string, string>;
  pattern: RegExp;
  /** Characters per group; 1 means any length will do. */
  unit: number;
  /** A run without this is an ordinary word, not this format. */
  requires?: RegExp;
}

export const KINDS: Kind[] = [
  {
    format: 'JWT',
    opId: 'jwt-decode',
    pattern: /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?/g,
    unit: 1,
  },
  {
    format: 'Base64url',
    opId: 'from-base64',
    args: { Alphabet: 'A-Za-z0-9-_' },
    pattern: /[A-Za-z0-9_-]{8,}/g,
    unit: 4,
    requires: /[-_]/,
  },
  {
    format: 'Base64',
    opId: 'from-base64',
    pattern: /[A-Za-z0-9+/]{8,}={0,2}/g,
    unit: 4,
  },
  {
    format: 'Hex',
    opId: 'from-hex',
    pattern: /[0-9a-fA-F]{8,}/g,
    unit: 2,
  },
  {
    format: 'URL encoding',
    opId: 'url-decode',
    pattern: /(?:%[0-9a-fA-F]{2})+/g,
    unit: 1,
  },
];

const MAX_SCAN = 64 * 1024;

/** How far into a run the payload is allowed to start. */
const MAX_SHIFT = 16;
const MIN_WINDOW = 8;
const MIN_DECODED_BYTES = 4;

/**
 * Tracks occupied input ranges using a bounded lazy segment tree.
 */
class OccupancyTree {
  private readonly occupied: Uint8Array;
  private readonly covered: Uint8Array;

  constructor(private readonly size: number) {
    this.occupied = new Uint8Array(size * 4);
    this.covered = new Uint8Array(size * 4);
  }

  hasOverlap(start: number, end: number): boolean {
    return this.query(1, 0, this.size, start, end);
  }

  claim(start: number, end: number): void {
    this.update(1, 0, this.size, start, end);
  }

  private query(node: number, left: number, right: number,
    start: number, end: number): boolean {
    if (end <= left || right <= start || !this.occupied[node]) return false;
    if (this.covered[node]) return true;

    const mid = (left + right) >>> 1;
    return this.query(node * 2, left, mid, start, end) ||
      this.query(node * 2 + 1, mid, right, start, end);
  }

  private update(node: number, left: number, right: number,
    start: number, end: number): void {
    if (end <= left || right <= start) return;

    if (start <= left && right <= end) {
      this.occupied[node] = 1;
      this.covered[node] = 1;
      return;
    }

    if (this.covered[node]) {
      this.occupied[node * 2] = 1;
      this.occupied[node * 2 + 1] = 1;
      this.covered[node * 2] = 1;
      this.covered[node * 2 + 1] = 1;
      this.covered[node] = 0;
    }

    const mid = (left + right) >>> 1;
    this.update(node * 2, left, mid, start, end);
    this.update(node * 2 + 1, mid, right, start, end);

    this.occupied[node] =
      (this.occupied[node * 2] ?? 0) | (this.occupied[node * 2 + 1] ?? 0);
    this.covered[node] =
      (this.covered[node * 2] ?? 0) & (this.covered[node * 2 + 1] ?? 0);
  }
}

function decodeCandidate(kind: Kind, text: string): { decoded: string } | null {
  const operation = getOperation(kind.opId);
  if (!operation) return null;

  try {
    const args = operation.args.map((item) => {
      const override = kind.args?.[item.name];
      return override === undefined ? { ...item } : { ...item, value: override };
    });

    const out = operation.run(text, args);
    return typeof out === 'string' ? { decoded: out } : null;
  } catch {
    return null;
  }
}
/*
 * What counts as having decoded something.
 *
 * Text is the common case and the strict one: valid UTF-8, printable, with a
 * letter in it. But a payload buried in a larger document is very often not
 * text at all — a PowerShell command stored as UTF-16LE, or a whole file — and
 * those are recognised by shape instead, or the scan would walk past exactly
 * the things worth finding.
 */
function acceptable(decoded: string): boolean {
  if (byteLength(decoded) < MIN_DECODED_BYTES) return false;
  if (isCleanText(decoded) && /[A-Za-z]/.test(decoded)) return true;

  const bytes = asBytes(decoded);
  return utf16leRatio(bytes) > 0.8 || matchSignature(bytes) !== null;
}

/**
 * The longest window inside a run that decodes to text.
 *
 * The whole run is tried first, and that ordering matters for more than
 * speed. Dropping four characters from the front of Base64 text drops three
 * bytes and leaves text behind, so a run that already decodes cleanly would
 * otherwise also "contain" every one of its own tails. When the whole run
 * decodes there is nothing embedded in it — it simply is the encoding.
 *
 * Longest wins among the rest, because a shorter window is almost always a
 * tail of the real one.
 */
interface CandidateWindow {
  start: number;
  text: string;
}

interface CandidateState {
  runOffset: number;
  best: {
    start: number;
    text: string;
    decoded: string;
    step: RecipeStep;
  } | null;
  windows: Generator<CandidateWindow> | null;
}

function* shiftedWindows(
  kind: Kind,
  run: string,
  whole: string,
): Generator<CandidateWindow> {
  const maxTrim = kind.unit - 1;
  const maxStart = Math.min(MAX_SHIFT, run.length - MIN_WINDOW);

  for (let start = 1; start <= maxStart; start++) {
    for (let end = run.length; end >= run.length - maxTrim; end--) {
      const length = end - start;

      if (length < MIN_WINDOW) continue;
      if (kind.unit > 1 && length % kind.unit !== 0) continue;

      const candidate = run.slice(start, end);
      if (candidate === whole) continue;
      if (kind.requires && !kind.requires.test(candidate)) continue;

      yield { start, text: candidate };
    }
  }
}

function collectedCandidates(candidates: CandidateState[]) {
  return candidates.flatMap((candidate) =>
    candidate.best
      ? [{ runOffset: candidate.runOffset, best: candidate.best }]
      : [],
  );
}

function isBase64TokenChar(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x61 && code <= 0x7a) ||
    code === 0x2b ||
    code === 0x2f ||
    code === 0x2d ||
    code === 0x5f
  );
}

function isMixedBase64Run(text: string, start: number, end: number): boolean {
  let left = start;
  while (left > 0 && isBase64TokenChar(text.charCodeAt(left - 1))) left--;
  let right = end;
  while (right < text.length && isBase64TokenChar(text.charCodeAt(right))) right++;

  let hasStd = false;
  let hasUrl = false;
  for (let i = left; i < right; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x2b || code === 0x2f) hasStd = true;
    else if (code === 0x2d || code === 0x5f) hasUrl = true;
    if (hasStd && hasUrl) return true;
  }
  return false;
}

export function findBestCandidates(
  kind: Kind,
  text: string,
  whole: string,
  shouldStop?: () => boolean,
  onWholeMatch?: () => void,
): Array<{
  runOffset: number;
  best: NonNullable<CandidateState['best']>;
}> {
  const candidates: CandidateState[] = [];

  /*
   * Regex matches are non-overlapping and each candidate is at least
   * MIN_WINDOW characters long. MAX_SCAN therefore bounds the number
   * of full candidates for each encoding kind.
   *
   * For shifted windows, each starting offset can produce at most one
   * length aligned to the encoding's group size. MAX_SHIFT therefore
   * bounds the number of shifted-window decode attempts per candidate.
   */

  // Pass 1: Examine every full candidate within the bounded scan.
  for (const hit of text.matchAll(kind.pattern)) {
    // The budget can end between candidates: a regex match and its decode are
    // cheap, but a long scan of many candidates is not.
    if (shouldStop?.()) return collectedCandidates(candidates);
    const run = hit[0];
    const runOffset = hit.index ?? 0;

    if (run.length < MIN_WINDOW) continue;
    if (kind.requires && !kind.requires.test(run)) continue;
    if (kind.opId === 'from-base64' && isMixedBase64Run(text, runOffset, runOffset + run.length)) {
      continue;
    }

    const full = decodeCandidate(kind, run);
    const fullAccepted = full !== null && acceptable(full.decoded);
    let best: CandidateState['best'] = null;

    if (fullAccepted) {
      if (run === whole) {
        onWholeMatch?.();
        return [];
      }

      const step = stepById(kind.opId, kind.args ?? {});
      if (step) {
        best = {
          start: 0,
          text: run,
          decoded: full.decoded,
          step,
        };
      }
    }

    candidates.push({
      runOffset,
      best,
      windows: fullAccepted
        ? null
        : shiftedWindows(kind, run, whole),
    });
  }

  // Pass 2: Give each candidate one shifted-window decode opportunity
  // per round. Windows are generated lazily, avoiding large eager arrays.
  let remainingCandidates = candidates.filter(
    (candidate) => candidate.windows !== null,
  );

  while (remainingCandidates.length > 0) {
    const nextRound: CandidateState[] = [];

    for (const candidate of remainingCandidates) {
      const windows = candidate.windows;
      if (!windows) continue;

      while (true) {
        // Each shifted-window decode is the expensive step, so the budget is
        // checked before every attempt.
        if (shouldStop?.()) return collectedCandidates(candidates);
        const next = windows.next();

        if (next.done) {
          candidate.windows = null;
          break;
        }

        const window = next.value;

        if (
          candidate.best &&
          window.text.length <= candidate.best.text.length
        ) {
          continue;
        }

        const result = decodeCandidate(kind, window.text);

        if (result && acceptable(result.decoded)) {
          const step = stepById(kind.opId, kind.args ?? {});

          if (step) {
            candidate.best = {
              start: window.start,
              text: window.text,
              decoded: result.decoded,
              step,
            };
          }
        }

        // One actual decode attempt per candidate per round.
        break;
      }

      if (candidate.windows !== null) {
        nextRound.push(candidate);
      }
    }

    remainingCandidates = nextRound;
  }

  return collectedCandidates(candidates);
}

function confidenceOf(decoded: string): number {
  const size = Math.min(byteLength(decoded), 48) / 240;
  const marker = containsMarker(decoded) ? 0.15 : 0;
  return Math.min(0.85, 0.55 + size + marker);
}

/**
 * Encoded data found inside something larger.
 *
 * Nothing that covers the whole input is returned — that is the ordinary
 * detector's job, and reporting it here as well would say the same thing
 * twice.
 */
export function findEmbedded(
  input: string,
  limit = 4,
  shouldStop?: () => boolean,
): Embedded[] {
  const text = input.length > MAX_SCAN ? input.slice(0, MAX_SCAN) : input;
  const whole = text.trim();
  if (whole.length < MIN_WINDOW + 1) return [];

  const found: Embedded[] = [];
  const claimed = new OccupancyTree(text.length);

  // A stop request ends the entire scan, even if the callback only signals once.
  let stopped = false;
  let wholeMatched = false;
  const stopRequested = shouldStop ? () => (stopped ||= shouldStop()) : undefined;

  for (const kind of KINDS) {
    if (stopRequested?.()) break;
    const candidates = findBestCandidates(kind, text, whole, stopRequested, () => {
      wholeMatched = true;
    });
    if (wholeMatched) return [];

    for (const candidate of candidates) {
      if (stopRequested?.()) break;
      const window = candidate.best;
      const offset = candidate.runOffset + window.start;
      const end = offset + window.text.length;

      if (claimed.hasOverlap(offset, end)) continue;

      const cut = stepById('take-bytes', {
        Start: offset,
        Length: window.text.length,
      });
      if (!cut) continue;

      claimed.claim(offset, end);
      found.push({
        format: kind.format,
        offset,
        length: window.text.length,
        source: window.text,
        decoded: window.decoded,
        preview: previewText(window.decoded),
        confidence: confidenceOf(window.decoded),
        steps: [cut, window.step],
      });
    }
  }

  return found
    .sort((a, b) => b.confidence - a.confidence || b.length - a.length)
    .slice(0, limit);
}
