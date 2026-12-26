import { Fragment, useMemo } from 'react';

export const MAX_HIGHLIGHT_CHARS = 128 * 1024;
export const MAX_HIGHLIGHT_TOKENS = 8000;

type Token = { text: string; kind: 'key' | 'string' | 'number' | 'literal' | 'punct' | 'space' };

function tokenise(source: string): Token[] | null {
  if (source.length > MAX_HIGHLIGHT_CHARS) return null;

  const tokens: Token[] = [];
  const pattern =
    /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(true|false|null)|([{}[\],])|(\s+)/g;

  let lastIndex = 0;
  let spanCount = 0;
  let match: RegExpExecArray | null;

  const pushSpan = (text: string, kind: Exclude<Token['kind'], 'space'>): boolean => {
    spanCount++;
    if (spanCount > MAX_HIGHLIGHT_TOKENS) return false;
    tokens.push({ text, kind });
    return true;
  };

  while ((match = pattern.exec(source)) !== null) {
    if (match.index > lastIndex) {
      if (!pushSpan(source.slice(lastIndex, match.index), 'punct')) return null;
    }
    const [full, str, colon, num, literal, punct, space] = match;
    if (str !== undefined) {
      if (!pushSpan(str, colon ? 'key' : 'string')) return null;
      if (colon && !pushSpan(colon, 'punct')) return null;
    } else if (num !== undefined) {
      if (!pushSpan(num, 'number')) return null;
    } else if (literal !== undefined) {
      if (!pushSpan(literal, 'literal')) return null;
    } else if (punct !== undefined) {
      if (!pushSpan(punct, 'punct')) return null;
    } else if (space !== undefined) {
      tokens.push({ text: space, kind: 'space' });
    }
    lastIndex = match.index + full.length;
  }

  if (lastIndex < source.length) {
    if (!pushSpan(source.slice(lastIndex), 'punct')) return null;
  }
  return tokens;
}

const COLORS: Record<Exclude<Token['kind'], 'space'>, string> = {
  key: 'var(--accent-text)',
  string: 'var(--green)',
  number: 'var(--blue)',
  literal: 'var(--amber)',
  punct: 'var(--text-muted)',
};

export function JsonView({ source }: { source: string }) {
  const tokens = useMemo(() => tokenise(source), [source]);
  if (tokens === null) return <>{source}</>;

  return (
    <>
      {tokens.map((token, i) => (
        <Fragment key={i}>
          {token.kind === 'space' ? (
            token.text
          ) : (
            <span style={{ color: COLORS[token.kind] }}>{token.text}</span>
          )}
        </Fragment>
      ))}
    </>
  );
}
