import { describe, expect, it } from 'vitest';
import { bake, encodeInput, renderText } from '../../src/engine/index';
import { bake as coreBake } from '../../src/engine/core/bake';
import { getOperation } from '../../src/engine/operations';
import type { Recipe } from '../../src/engine/types';


type Entry = string | [string, Record<string, string | number | boolean>];

function recipe(...entries: Entry[]): Recipe {
  return {
    id: 'test',
    name: 'test',
    steps: entries.map((entry, i) => {
      const [opId, overrides] = typeof entry === 'string' ? [entry, {}] : entry;
      const op = getOperation(opId);
      if (!op) throw new Error(`Unknown operation '${opId}'`);
      return {
        uid: `s${i}`,
        opId,
        args: op.args.map((a) => ({ ...a, value: overrides[a.name] ?? a.value })),
        disabled: false,
      };
    }),
  };
}

async function run(input: string, ...entries: Entry[]): Promise<string> {
  const result = await bake(input, recipe(...entries));
  if (result.error) throw new Error(`${String(entries[0])}: ${result.error.message}`);
  return renderText(result.output);
}

async function runText(input: string, ...entries: Entry[]): Promise<string> {
  const result = await coreBake(input, recipe(...entries), true);
  if (result.error) throw new Error(`${String(entries[0])}: ${result.error.message}`);
  return result.output;
}

async function runWorkbench(input: string, ...entries: Entry[]): Promise<string> {
  const result = await bake(encodeInput(input, 'UTF-8'), recipe(...entries));
  if (result.error) throw new Error(`${String(entries[0])}: ${result.error.message}`);
  return renderText(result.output);
}

describe('PHP serialization', () => {
  it('reads the published examples', async () => {
    expect(JSON.parse(await run('a:0:{}', 'php-deserialize'))).toEqual({});
    expect(JSON.parse(await run('i:10;', 'php-deserialize'))).toBe(10);
    expect(JSON.parse(await run('s:17:"PHP Serialization";', 'php-deserialize'))).toBe(
      'PHP Serialization',
    );
    expect(
      JSON.parse(await run('a:2:{s:1:"a";i:10;i:0;a:1:{s:2:"ab";b:1;}}', 'php-deserialize')),
    ).toEqual({ a: 10, '0': { ab: true } });
  });

  it('writes what PHP would write', async () => {
    expect(await run('{"a":10}', 'php-serialize')).toBe('a:1:{s:1:"a";i:10;}');
    expect(await run('[1,2]', 'php-serialize')).toBe('a:2:{i:0;i:1;i:1;i:2;}');
    expect(await run('null', 'php-serialize')).toBe('N;');
    expect(await run('true', 'php-serialize')).toBe('b:1;');
    expect(await run('1.5', 'php-serialize')).toBe('d:1.5;');
  });

  it('round-trips a nested structure', async () => {
    const value = '{"name":"test","items":[1,2,3],"ok":true}';
    expect(JSON.parse(await run(value, 'php-serialize', 'php-deserialize'))).toEqual(
      JSON.parse(value),
    );
  });

  it('counts UTF-8 bytes rather than UTF-16 code units', async () => {
    expect(await run('"é"', 'php-serialize')).toBe('s:2:"é";');
    expect(await run('"😀"', 'php-serialize')).toBe('s:4:"😀";');
    expect(await run('{"name":"café","emoji":"😀"}', 'php-serialize')).toBe(
      'a:2:{s:4:"name";s:5:"café";s:5:"emoji";s:4:"😀";}',
    );
  });

  it('reads UTF-8 byte lengths and round-trips non-ASCII text', async () => {
    expect(JSON.parse(await runText('s:2:"é";', 'php-deserialize'))).toBe('é');
    expect(await runText('s:4:"😀";', 'php-deserialize')).toBe('"😀"');
    expect(
      JSON.parse(await runWorkbench('{"name":"café","emoji":"😀"}', 'php-serialize', 'php-deserialize')),
    ).toEqual({ name: 'café', emoji: '😀' });
  });

  it('does not double-encode UTF-8 bytes from the workbench', async () => {
    expect(await runWorkbench('"é"', 'php-serialize')).toBe('s:2:"é";');
    expect(await runWorkbench('"😀"', 'php-serialize')).toBe('s:4:"😀";');
    expect(await runWorkbench('s:2:"é";', 'php-deserialize')).toBe('"é"');
  });

  it('round-trips a non-ASCII key', async () => {
    const serialized = await runText('{"clé":"v"}', 'php-serialize');
    expect(serialized).toBe('a:1:{s:4:"clé";s:1:"v";}');
    expect(JSON.parse(await runText(serialized, 'php-deserialize'))).toEqual({ clé: 'v' });
  });

  it('advances the byte cursor past a non-ASCII value to the next field', async () => {
    expect(await runText('{"a":"é","b":1}', 'php-serialize')).toBe(
      'a:2:{s:1:"a";s:2:"é";s:1:"b";i:1;}',
    );
    expect(
      JSON.parse(await runText('a:2:{s:1:"a";s:2:"é";s:1:"b";i:1;}', 'php-deserialize')),
    ).toEqual({ a: 'é', b: 1 });
  });

  it('does not infer text from valid UTF-8 in byte chains', async () => {
    expect(await runText('"Ã©"', 'php-serialize')).toBe('s:4:"Ã©";');
    expect(JSON.parse(await runText('s:4:"Ã©";', 'php-deserialize'))).toBe('Ã©');
    expect(await run('22 c3 a9 22', 'from-hex', 'php-serialize')).toBe('s:2:"é";');
    expect(await run('22 c3 83 c2 a9 22', 'from-hex', 'php-serialize')).toBe('s:4:"Ã©";');
  });

  it('preserves a leading U+FEFF inside PHP strings in text and byte paths', async () => {
    const bom = '\uFEFF';
    expect(await runText(`"${bom}abc"`, 'php-serialize')).toBe(`s:6:"${bom}abc";`);
    expect(JSON.parse(await runText(`s:6:"${bom}abc";`, 'php-deserialize'))).toBe(`${bom}abc`);
    expect(await runWorkbench(`"${bom}abc"`, 'php-serialize')).toBe(`s:6:"${bom}abc";`);
    expect(JSON.parse(await runWorkbench(`s:6:"${bom}abc";`, 'php-deserialize'))).toBe(
      `${bom}abc`,
    );
    expect(await run('22 ef bb bf 61 62 63 22', 'from-hex', 'php-serialize')).toBe(
      `s:6:"${bom}abc";`,
    );
    expect(
      JSON.parse(await run('22 ef bb bf 61 62 63 22', 'from-hex', 'php-serialize', 'php-deserialize')),
    ).toBe(`${bom}abc`);
  });

  it('rejects declared lengths that cut a multibyte character short', async () => {
    for (const malformed of [
      's:1:"é";',
      's:2:"😀";',
      'a:2:{s:1:"a";s:1:"é";s:1:"b";i:1;}',
    ]) {
      await expect(runWorkbench(malformed, 'php-deserialize')).rejects.toThrow(/Expected '"'/);
    }
  });
});

describe('Microsoft encoded script', () => {
  it('decodes the published sample', async () => {
    const encoded =
      '#@~^RQAAAA==-mD~sX|:/TP{~J:+dYbxL~@!F@*@!+@*@!&@*eEI@#@&@#@&' +
      String.fromCharCode(0x7f) +
      'jm.raY 214Wv:zms/obI0xEAAA==^#~@';
    expect(await run(encoded, 'microsoft-script-decoder')).toBe(
      'var my_msg = "Testing <1><2><3>!";\r\n\r\nWScript.Echo(my_msg);',
    );
  });

  it('says so when there is no encoded block', async () => {
    const result = await bake('plain text', recipe('microsoft-script-decoder'));
    expect(result.error?.message).toMatch(/No .* encoded block/);
  });
});

describe('formatting', () => {
  it('minifies JavaScript without touching literals', async () => {
    const source = 'function f( a ) {\n  // a comment\n  return a + " spaced string ";\n}';
    const minified = await run(source, 'javascript-minify');
    expect(minified).toContain('" spaced string "');
    expect(minified).not.toContain('a comment');
    expect(minified).not.toContain('\n');
  });

  it('leaves a regular expression alone', async () => {
    const source = 'const re = /a\\/b[/]c/g; const d = 4 / 2;';
    expect(await run(source, 'javascript-minify')).toContain('/a\\/b[/]c/g');
  });

  it('re-indents by brace depth', async () => {
    const beautified = await run('if(a){b();if(c){d();}}', [
      'javascript-beautify',
      { 'Indent string': '  ' },
    ]);
    expect(beautified).toBe('if(a) {\n  b();\n  if(c) {\n    d();\n  }\n}');
  });

  it('formats and minifies CSS', async () => {
    expect(await run('a{color:red;background:blue}', ['css-beautify', { 'Indent string': '  ' }])).toBe(
      'a {\n  color: red;\n  background: blue\n}',
    );
    expect(await run('a {\n  color: red;\n}\n', 'css-minify')).toBe('a{color:red}');
    expect(await run('/* keep */ a { color: red }', ['css-minify', { 'Preserve comments': true }])).toContain(
      'keep',
    );
  });

  it('breaks a query at its clauses', async () => {
    const sql = 'SELECT a, b FROM t WHERE a = 1 AND b = 2 ORDER BY a';
    const pretty = await run(sql, ['sql-beautify', { 'Indent string': '  ' }]);
    expect(pretty.split('\n')[0]).toBe('SELECT a, b');
    expect(pretty).toContain('\nFROM t');
    expect(pretty).toContain('\n  AND b = 2');
    expect(await run(pretty, 'sql-minify')).toBe(sql);
  });

  it('renders Markdown as escaped HTML', async () => {
    const html = await run('# Title\n\nSome **bold** and `code`.\n\n- one\n- two', 'render-markdown');
    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<li>one</li>');
  });

  it('escapes markup inside the Markdown it renders', async () => {
    expect(await run('<script>alert(1)</script>', 'render-markdown')).toBe(
      '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    );
  });
});
