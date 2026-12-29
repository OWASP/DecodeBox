import type { AnalysisNode } from './types';
import type { RecipeStep } from '../types';
import { flatten } from './report';
import { renderText } from '../core/bytes';


export interface LayerMatch {
  nodeId: string;
  format: string;
  depth: number;
  path: string;
  offset: number;
  match: string;
  before: string;
  after: string;
  steps: RecipeStep[];
}

export interface LayerSearchResult {
  matches: LayerMatch[];
  truncated: boolean;
}

export interface FindOptions {
  caseSensitive: boolean;
  regex: boolean;
  maxPerLayer: number;
  maxTotal: number;
  context: number;
}

export const DEFAULT_FIND_OPTIONS: FindOptions = {
  caseSensitive: false,
  regex: false,
  maxPerLayer: 20,
  maxTotal: 200,
  context: 40,
};

const MAX_SCAN = 512 * 1024;

function escapeLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matcher(query: string, options: FindOptions): RegExp | null {
  const source = options.regex ? query : escapeLiteral(query);
  try {
    return new RegExp(source, options.caseSensitive ? 'g' : 'gi');
  } catch {
    return null;
  }
}

function searchNode(
  node: AnalysisNode,
  pattern: RegExp,
  options: FindOptions,
  remaining: number,
): LayerSearchResult {
  const rendered = renderText(node.output);
  const truncated = rendered.length > MAX_SCAN;
  const text = truncated ? rendered.slice(0, MAX_SCAN) : rendered;
  const found: LayerMatch[] = [];

  pattern.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (found.length >= options.maxPerLayer || found.length >= remaining) break;

    const offset = match.index;
    found.push({
      nodeId: node.id,
      format: node.format,
      depth: node.depth,
      path: node.path,
      offset,
      match: match[0],
      before: text.slice(Math.max(0, offset - options.context), offset),
      after: text.slice(offset + match[0].length, offset + match[0].length + options.context),
      steps: node.steps,
    });

    if (match[0].length === 0) pattern.lastIndex += 1;
  }

  return { matches: found, truncated };
}

export function findInLayersWithStatus(
  root: AnalysisNode,
  query: string,
  options: Partial<FindOptions> = {},
): LayerSearchResult {
  const opts = { ...DEFAULT_FIND_OPTIONS, ...options };
  if (query.length === 0) return { matches: [], truncated: false };

  const pattern = matcher(query, opts);
  if (!pattern) return { matches: [], truncated: false };

  const matches: LayerMatch[] = [];
  let truncated = false;
  for (const node of flatten(root).sort((a, b) => a.depth - b.depth)) {
    if (matches.length >= opts.maxTotal) break;
    const result = searchNode(node, pattern, opts, opts.maxTotal - matches.length);
    matches.push(...result.matches);
    truncated = truncated || result.truncated;
  }

  return { matches, truncated };
}

export function findInLayers(
  root: AnalysisNode,
  query: string,
  options: Partial<FindOptions> = {},
): LayerMatch[] {
  return findInLayersWithStatus(root, query, options).matches;
}

export function isValidQuery(query: string, regex: boolean): boolean {
  if (!regex || query.length === 0) return true;
  try {
    new RegExp(query);
    return true;
  } catch {
    return false;
  }
}
