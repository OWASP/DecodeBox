import { describe, expect, it } from 'vitest';
import { removeAll } from '../../src/engine/core/strip';
import { getOperation } from '../../src/engine/operations';

async function runOp(id: string, input: string, overrides: Record<string, unknown> = {}) {
  const op = getOperation(id);
  if (!op) throw new Error(`no operation ${id}`);
  const args = op.args.map((a) => (a.name in overrides ? { ...a, value: overrides[a.name] } : a));
  return op.run(input, args as typeof op.args);
}

describe('Strip comments (C / JavaScript)', () => {
  it.each([
    "const quote = /[']/;",
    'const quote = /"/;',
    String.raw`const path = /[/'"]a\\b\//g;`,
    'const half = total / 2;',
    'const half = total / 2 / 3;',
    'const value = x++ / 2;',
    "const s = 'abc' / 3;",
    "return /[']/g;",
    "const s = /[']/; const t = 'a//b';",
  ])('removes real comments after %s and on the next line', async (code) => {
    expect(await runOp('strip-comments', `${code} // note\nnext(); // note`)).toBe(`${code} \nnext();`);
  });

  it('distinguishes division from a regex across real block comments', async () => {
    const input = "const ratio = a /* x */ / b; const re = /* y */ /[']/; // note";
    expect(await runOp('strip-comments', input)).toBe("const ratio = a  / b; const re =  /[']/;");
  });

  it('resumes scanning after an unescaped line break in a malformed string', async () => {
    expect(await runOp('strip-comments', 'const s = "broken\r\nnext(); // note')).toBe('const s = "broken\r\nnext();');
  });

  it('preserves escaped CRLF continuations inside strings', async () => {
    const code = 'const s = "abc\\\r\n// still text";';
    expect(await runOp('strip-comments', code + ' // note')).toBe(code);
  });

  it.each([
    '"a//b"',
    "'a//b'",
    '"a/*b*/c"',
    "'a/*b*/c'",
    String.raw`"a\"//b"`,
    String.raw`'a\'/*b*/c'`,
    String.raw`"path\\"`,
  ])('preserves %s and removes the following line comment', async (literal) => {
    const code = `const s = ${literal};`;
    expect(await runOp('strip-comments', `${code} // note`)).toBe(code);
  });

  it('removes a real block comment even when it contains a quote and //', async () => {
    const input = 'const a = "/*keep*/";/* " //\nstill a comment */\nconst b = 2;';
    expect(await runOp('strip-comments', input)).toBe('const a = "/*keep*/";\nconst b = 2;');
  });

  it('preserves unterminated block comment text', async () => {
    expect(await runOp('strip-comments', 'const a = "/*keep*/"; /* unterminated')).toBe(
      'const a = "/*keep*/"; /* unterminated',
    );
  });

  it('keeps unquoted URL schemes and stops line comments at the line ending', async () => {
    const input = 'https://example.org // note\r\nhttp://example.org';
    expect(await runOp('strip-comments', input)).toBe('https://example.org \r\nhttp://example.org');
  });
});

describe('removing markup leaves none behind', () => {
  it('repeats until a removal no longer rebuilds a match', () => {
    // One pass over "aabb" removes the middle "ab" and joins the rest into a new "ab".
    expect('aabb'.replace(/ab/g, '')).toBe('ab');
    expect(removeAll('aabb', /ab/g)).toBe('');
    expect(removeAll('<<b>b>bold</b>', /<[^>]+>/g)).not.toMatch(/<[^>]+>/);
    expect(removeAll('plain text', /<[^>]+>/g)).toBe('plain text');
  });

  it('Strip HTML tags leaves no tag that one pass would have rebuilt', async () => {
    const out = String(await runOp('strip-html', '<p>Hi <scr<script>x</script>ipt>alert(1)</script> there</p>'));
    expect(out).not.toMatch(/<[^>]+>/);
    expect(out).toContain('Hi');
    expect(out).toContain('there');
  });

  it('Strip comments (XML / HTML) removes nested comment fragments', async () => {
    const out = String(await runOp('strip-comments', '<a/><!-<!---->- hidden --><b/>', { Style: 'XML / HTML' }));
    expect(out).not.toContain('<!--');
    expect(out).not.toContain('hidden');
  });
});
