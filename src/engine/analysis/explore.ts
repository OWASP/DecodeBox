import { runtime } from '../runtime';
import type { Layer, RecipeStep } from '../types';
import { getOperation } from '../operations';
import { byteLength, previewText } from '../core/bytes';
import { randomId } from '../core/uid';
import { detect } from '../detection/detect';
import { findEmbeddedWithStatus } from '../detection/embedded';
import type { AnalysisNode, AnalyseOptions } from './types';


interface Decoded {
  output: string;
  format: string;
  confidence: number;
  step: RecipeStep;
}

/**
 * Carries the decode chain already produced by the decoder, together with
 * whether decoding stopped because of a depth or time budget limit.
 *
 * Reusing these layers avoids repeating the expensive decoding work during
 * analysis. An empty layers array means the supplied chain has been exhausted.
 */
export interface Spine {
  layers: readonly Layer[];
  truncated: boolean;
}

interface Budget {
  nodes: number;
  deadline: number;
  seen: Set<string>;
  truncated: boolean;
}

function exhausted(budget: Budget): boolean {
  if (runtime.now() > budget.deadline) {
    budget.truncated = true;
    return true;
  }
  return false;
}

async function decodeBest(text: string, options: AnalyseOptions): Promise<Decoded | null> {
  const candidates = await detect(text);
  const best = candidates[0];
  if (!best || best.confidence < options.threshold) return null;

  const step = best.steps[0];
  if (!step) return null;

  const operation = getOperation(step.opId);
  if (!operation) return null;

  try {
    const output = await Promise.resolve(operation.run(text, step.args));
    if (output === text || output.length === 0) return null;
    return { output, format: best.format, confidence: best.confidence, step };
  } catch {
    return null;
  }
}

/**
 * The parent's path with one more format on the end, repeats counted.
 *
 * Written out in full, forty-four layers of Base64 is six lines of the same
 * word in every finding, every search hit and every panel that shows where a
 * layer came from.
 */
function extendPath(parentPath: string, format: string): string {
  if (parentPath.length === 0) return format;

  const parts = parentPath.split(' → ');
  const last = parts[parts.length - 1] ?? '';
  const repeated = /^(.*) ×(\d+)$/.exec(last);

  if (repeated && repeated[1] === format) {
    parts[parts.length - 1] = `${format} ×${Number(repeated[2]) + 1}`;
  } else if (last === format) {
    parts[parts.length - 1] = `${format} ×2`;
  } else {
    parts.push(format);
  }

  return parts.join(' → ');
}

function makeNode(
  format: string,
  confidence: number,
  depth: number,
  parentPath: string,
  output: string,
  steps: RecipeStep[],
  origin?: { label: string; offset: number },
): AnalysisNode {
  const path = extendPath(parentPath, format);
  return {
    id: randomId(`${format}-${depth}`),
    format,
    confidence,
    depth,
    path,
    byteLength: byteLength(output),
    output,
    preview: previewText(output, 120),
    steps,
    children: [],
    ...(origin ? { origin } : {}),
  };
}

function fromSpine(spine: readonly Layer[] | null): Decoded | null {
  const next = spine?.[0];
  const step = next?.steps[next.steps.length - 1];
  if (!next || !step) return null;

  return { output: next.output, format: next.format, confidence: next.confidence, step };
}

async function walk(
  node: AnalysisNode,
  options: AnalyseOptions,
  budget: Budget,
  spine: readonly Layer[] | null,
): Promise<void> {
  if (exhausted(budget)) return;

  if (node.depth >= options.maxDepth) {
    const next = fromSpine(spine);
    if (next && !budget.seen.has(next.output)) {
      budget.truncated = true;
    }
    return;
  }

  // Don't start decoding or scanning after the node budget is exhausted.
  // A shared spine tells us whether a known layer would be skipped.
  if (budget.nodes >= options.maxNodes) {
    const next = fromSpine(spine);
    if (next && !budget.seen.has(next.output)) {
      budget.truncated = true;
    } else if (budget.nodes > 1) {
      // The budget was consumed by exploration, so further scanning is skipped.
      budget.truncated = true;
    }
    return;
  }

  const whole = spine === null ? await decodeBest(node.output, options) : fromSpine(spine);
  if (whole && !budget.seen.has(whole.output)) {
    if (budget.nodes >= options.maxNodes) {
      budget.truncated = true;
      return;
    }

    budget.seen.add(whole.output);
    budget.nodes++;

    const child = makeNode(
      whole.format,
      whole.confidence,
      node.depth + 1,
      node.path,
      whole.output,
      [...node.steps, whole.step],
    );
    node.children.push(child);
    await walk(child, options, budget, spine === null ? null : spine.slice(1));
  }

  // Recursive exploration may have consumed the remaining node budget.
  if (budget.nodes >= options.maxNodes) return;

  /*
   * Then the parts. A layer is rarely the whole story: a JSON body with one
   * Base64 field, a log line with a JWT in it, or plain text with a payload
   * glued to the end all decode in part and not in whole.
   *
   * These children carry the steps that cut the payload out before decoding
   * it, so a branch of the tree is a recipe that runs, not just a label.
   */
  /*
   * The scan itself is synchronous, so the loop below cannot check the budget
   * while it works: the deadline is handed in, and checked again once the scan
   * has run, which also covers the empty result the loop body would skip (#99).
   */
  const embeddedScan = findEmbeddedWithStatus(node.output, 4, () => exhausted(budget));
  budget.truncated = budget.truncated || embeddedScan.truncated;
  if (exhausted(budget)) return;

  for (const find of embeddedScan.embedded) {
    if (exhausted(budget)) return;
    if (budget.seen.has(find.decoded)) continue;

    if (budget.nodes >= options.maxNodes) {
      budget.truncated = true;
      return;
    }

    budget.seen.add(find.decoded);
    budget.nodes++;

    const child = makeNode(
      find.format,
      find.confidence,
      node.depth + 1,
      node.path,
      find.decoded,
      [...node.steps, ...find.steps],
      { label: find.format, offset: find.offset },
    );
    node.children.push(child);
    // A branch is nothing the decoder walked, so it is explored from here.
    await walk(child, options, budget, null);
  }
}

export async function explore(
  input: string,
  options: AnalyseOptions,
  spine: Spine | null = null,
): Promise<{ root: AnalysisNode; nodes: number; truncated: boolean }> {
  const root = makeNode('Input', 1, 0, '', input, []);
  root.path = 'Input';

  const budget: Budget = {
    nodes: 1,
    deadline: runtime.now() + options.budgetMs,
    seen: new Set([input]),
    truncated: false,
  };

  budget.truncated = spine?.truncated ?? false;

  if (input.trim().length > 0) {
    await walk(root, options, budget, spine?.layers ?? null);
  }

  return { root, nodes: budget.nodes, truncated: budget.truncated };
}

export { flatten } from './report';
