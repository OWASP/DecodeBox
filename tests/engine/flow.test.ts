import { describe, expect, it } from 'vitest';
import { bake, renderText } from '../../src/engine/index';
import { getOperation } from '../../src/engine/operations';
import type { Recipe } from '../../src/engine/types';

type Entry = string | [string, Record<string, string | number | boolean>];

function recipe(...entries: Entry[]): Recipe {
  return {
    id: 'flow',
    name: 'flow',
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
  if (result.error) throw new Error(`step ${result.error.stepIndex}: ${result.error.message}`);
  return renderText(result.output);
}

describe('fork', () => {
  it.each([
    ['literal newline escape', '\\\\n', '\\n'],
    ['literal carriage return escape', '\\\\r', '\\r'],
    ['literal tab escape', '\\\\t', '\\t'],
    ['literal null escape', '\\\\0', '\\0'],
    ['newline', '\\n', '\n'],
    ['carriage return', '\\r', '\r'],
    ['tab', '\\t', '\t'],
    ['null', '\\0', '\0'],
    ['literal backslash', '\\\\', '\\'],
    ['consecutive backslashes', '\\\\\\\\', '\\\\'],
    ['backslash followed by newline', '\\\\\\n', '\\\n'],
    ['unknown escape', '\\q', '\\q'],
    ['trailing backslash', ':\\', ':\\'],
  ])('handles %s in both delimiters', async (_, escaped, delimiter) => {
    expect(await run(
      'a' + delimiter + 'b',
      ['fork', { 'Split on': escaped, 'Join with': escaped }],
      'to-base64',
    )).toBe('YQ==' + delimiter + 'Yg==');
  });

  it('runs one branch for an empty split delimiter and concatenates for an empty join', async () => {
    expect(await run('ab', ['fork', { 'Split on': '' }], 'to-base64')).toBe('YWI=');
    expect(await run('a,b', ['fork', { 'Split on': ',', 'Join with': '' }], 'to-base64')).toBe(
      'YQ==Yg==',
    );
  });

  it('runs the following operations on each piece separately', async () => {
    const lines = ['aGVsbG8=', 'd29ybGQ=', 'YWdhaW4='].join('\n');
    expect(await run(lines, 'fork', 'from-base64')).toBe('hello\nworld\nagain');
  });

  it('honours the split and join delimiters, including escapes', async () => {
    const csv = 'aGVsbG8=,d29ybGQ=';
    expect(
      await run(csv, ['fork', { 'Split on': ',', 'Join with': ' | ' }], 'from-base64'),
    ).toBe('hello | world');
  });

  it('ends at a Merge and continues afterwards', async () => {
    const out = await run('aGVsbG8=\nd29ybGQ=', 'fork', 'from-base64', 'merge', 'to-upper-case');
    expect(out).toBe('HELLO\nWORLD');
  });

  it('keeps going when one branch fails', async () => {
    const out = await run('aGVsbG8=\n!!!not base64!!!\nd29ybGQ=', 'fork', 'from-base64');
    expect(out.split('\n')[0]).toBe('hello');
    expect(out.split('\n')[2]).toBe('world');
  });

  it('reports the Jump error after ignoring a Fork branch error', async () => {
    const result = await bake('44\nZZ', recipe('fork', 'from-hex', 'merge', 'jump'));
    expect(result.error?.stepIndex).toBe(3);
    expect(result.error?.message).toBe("No label called 'top' in this recipe.");
  });

  it('fails the whole recipe when told not to ignore errors', async () => {
    const result = await bake(
      'aGVsbG8=\n%%%',
      recipe(['fork', { 'Ignore errors': false }], 'from-hex'),
    );
    expect(result.error).toBeDefined();
  });

  it('nests', async () => {
    const input = 'aGk=,dGhlcmU=;YWxs,Z29vZA==';
    const out = await run(
      input,
      ['fork', { 'Split on': ';', 'Join with': ' / ' }],
      ['fork', { 'Split on': ',', 'Join with': '+' }],
      'from-base64',
      'merge',
      'merge',
    );
    expect(out).toBe('hi+there / all+good');
  });

  it('gives each branch its own jump budget', async () => {
    const out = await run(
      'YUdWc2JHOD0=\nZDI5eWJHUT0=',
      'fork',
      ['label', { Name: 'top' }],
      'from-base64',
      ['conditional-jump', { Pattern: '^[A-Za-z0-9+/=]+$', Label: 'top', 'Maximum jumps': 1 }],
      'merge',
    );
    expect(out).toBe('hello\nworld');
  });

  it('inherits parent registers without leaking branch updates to siblings or outer scope', async () => {
    const out = await run(
      'p=11\nk=22;x\nnokey;x',
      ['register', { Pattern: 'p=(\\d+)' }],
      ['find-replace', { Find: 'p=11\n', Replace: '' }],
      'fork',
      ['register', { Pattern: 'k=(\\d+)' }],
      ['find-replace', { Find: 'x', Replace: '$R0' }],
      'merge',
      ['find-replace', { Find: 'nokey', Replace: '$R0' }],
    );
    expect(out).toBe('k=22;22\n11;11');
  });

  it('does not leak registers across siblings after an ignored branch failure', async () => {
    const out = await run(
      '41\nnokey',
      ['fork', { 'Ignore errors': true }],
      ['register', { Pattern: '(\\d+)' }],
      ['find-replace', { Find: 'nokey', Replace: '$R0' }],
      ['conditional-jump', { Pattern: '^\\d+$', Label: 'missing' }],
      'merge',
    );
    expect(out).toBe('41\n$R0');
  });

  it('preserves the inner step index when a branch fails with Ignore errors disabled', async () => {
    const result = await bake(
      '44\nZZ',
      recipe(['fork', { 'Ignore errors': false }], 'from-hex', 'merge'),
    );
    expect(result.error?.stepIndex).toBe(1);
  });
});

describe('subsection', () => {
  it('transforms only the matching parts and leaves the rest alone', async () => {
    const log = 'user=aGVsbG8= action=login user=d29ybGQ=';
    const out = await run(
      log,
      ['subsection', { Pattern: '(?<=user=)[A-Za-z0-9+/=]+' }],
      'from-base64',
    );
    expect(out).toBe('user=hello action=login user=world');
  });

  it('leaves a non-matching input untouched', async () => {
    expect(await run('nothing here', ['subsection', { Pattern: 'zzz' }], 'to-upper-case')).toBe(
      'nothing here',
    );
  });

  it('keeps the surrounding text when a section fails to convert', async () => {
    const out = await run('a=61626 b=616263', ['subsection', { Pattern: '[0-9a-f]{5,}' }], 'from-hex');
    expect(out).toBe('a=61626 b=abc');
  });

  it('reports the Jump error after ignoring a Subsection match error', async () => {
    const result = await bake(
      'a=61626 b=616263',
      recipe(
        ['subsection', { Pattern: '[0-9a-f]{5,}', 'Ignore errors': true }],
        'from-hex',
        'merge',
        'jump',
      ),
    );

    expect(result.error?.stepIndex).toBe(3);
    expect(result.error?.message).toBe("No label called 'top' in this recipe.");
  });

  it('gives each matched section its own jump budget', async () => {
    const out = await run(
      'user=YUdWc2JHOD0= user=ZDI5eWJHUT0=',
      ['subsection', { Pattern: '(?<=user=)[A-Za-z0-9+/=]+' }],
      ['label', { Name: 'top' }],
      'from-base64',
      ['conditional-jump', { Pattern: '^[A-Za-z0-9+/=]+$', Label: 'top', 'Maximum jumps': 1 }],
      'merge',
    );
    expect(out).toBe('user=hello user=world');
  });

  it('inherits parent registers without leaking updates across sections', async () => {
    const out = await run(
      'p=11 [k=22;x] [nokey;x]',
      ['register', { Pattern: 'p=(\\d+)' }],
      ['subsection', { Pattern: '\\[[^\\]]+\\]' }],
      ['register', { Pattern: 'k=(\\d+)' }],
      ['find-replace', { Find: 'x', Replace: '$R0' }],
      'merge',
    );
    expect(out).toBe('p=11 [k=22;22] [nokey;11]');
  });
});

describe('register', () => {
  it('captures groups and substitutes them into later arguments', async () => {
    const out = await run(
      'key=41; payload',
      ['register', { Pattern: 'key=([0-9a-f]{2})' }],
      ['find-replace', { Find: 'key=41; ', Replace: '' }],
      ['xor', { Key: '$R0' }],
    );
    const back = await run(out, ['xor', { Key: '41' }]);
    expect(back).toBe('payload');
  });

  it('leaves the placeholder alone when nothing was captured', async () => {
    const out = await run(
      'no key here',
      ['register', { Pattern: 'key=([0-9a-f]+)' }],
      ['find-replace', { Find: 'here', Replace: '$R0' }],
    );
    expect(out).toBe('no key $R0');
  });

  it('does not mutate the recipe it was given', async () => {
    const r = recipe(
      ['register', { Pattern: '(\\d+)' }],
      ['find-replace', { Find: 'x', Replace: '$R0' }],
    );
    await bake('42 x', r);
    const second = await bake('99 x', r);
    expect(second.output).toBe('99 99');
  });
});

describe('jumps', () => {
  it('loops until the condition stops matching', async () => {
    const triple = btoa(btoa(btoa('deep secret')));
    const out = await run(
      triple,
      ['label', { Name: 'top' }],
      'from-base64',
      ['conditional-jump', { Pattern: '^[A-Za-z0-9+/=]+$', Label: 'top', 'Maximum jumps': 5 }],
    );
    expect(out).toBe('deep secret');
  });

  it('stops at the jump ceiling rather than looping forever', async () => {
    const started = Date.now();
    const result = await bake(
      'aaaa',
      recipe(['label', { Name: 'top' }], ['jump', { Label: 'top', 'Maximum jumps': 3 }]),
    );
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.error).toBeUndefined();
    expect(result.output).toBe('aaaa');
  });

  it('reports a missing label instead of hanging', async () => {
    const result = await bake('x', recipe(['jump', { Label: 'nowhere' }]));
    expect(result.error?.message).toContain('nowhere');
  });

  it('skips the jump when the condition does not hold', async () => {
    const out = await run(
      'plain text',
      ['label', { Name: 'top' }],
      ['conditional-jump', { Pattern: '^[0-9]+$', Label: 'top' }],
      'to-upper-case',
    );
    expect(out).toBe('PLAIN TEXT');
  });

  it('ignores disabled labels when resolving Jump targets', async () => {
    const r = recipe(['label', { Name: 'top' }], ['jump', { Label: 'top' }]);
    r.steps[0]!.disabled = true;

    const result = await bake('x', r);

    expect(result.error?.stepIndex).toBe(1);
    expect(result.error?.message).toBe("No label called 'top' in this recipe.");
  });

  it('ignores disabled labels when resolving Conditional Jump targets', async () => {
    const r = recipe(
      ['label', { Name: 'top' }],
      ['conditional-jump', { Pattern: '.', Label: 'top' }],
    );
    r.steps[0]!.disabled = true;

    const result = await bake('x', r);

    expect(result.error?.stepIndex).toBe(1);
    expect(result.error?.message).toBe("No label called 'top' in this recipe.");
  });

  it('does not resolve a Conditional Jump target when its condition is not met', async () => {
    const r = recipe(
      ['label', { Name: 'top' }],
      ['conditional-jump', { Pattern: '^\\d+$', Label: 'top' }],
      'to-upper-case',
    );
    r.steps[0]!.disabled = true;

    const result = await bake('plain text', r);

    expect(result.error).toBeUndefined();
    expect(result.output).toBe('PLAIN TEXT');
  });

  it('continues to resolve enabled Jump targets', async () => {
    const out = await run(
      'HELLO',
      ['jump', { Label: 'top' }],
      'to-upper-case',
      ['label', { Name: 'top' }],
      'to-lower-case',
    );

    expect(out).toBe('hello');
  });

  it('selects the enabled label when duplicate names include a disabled label', async () => {
    const r = recipe(
      ['label', { Name: 'top' }],
      'to-base64',
      ['label', { Name: 'top' }],
      'to-upper-case',
      ['jump', { Label: 'top', 'Maximum jumps': 1 }],
    );
    r.steps[0]!.disabled = true;

    const result = await bake('hello', r);

    expect(result.error).toBeUndefined();
    expect(result.output).toBe(btoa('hello').toUpperCase());
  });

  it('does not resolve a Jump or Conditional Jump to a label inside a Fork block', async () => {
    const jumpResult = await bake(
      'a\nb',
      recipe(
        'fork',
        ['label', { Name: 'inner' }],
        'to-base64',
        'merge',
        ['jump', { Label: 'inner', 'Maximum jumps': 1 }],
      ),
    );
    expect(jumpResult.error?.stepIndex).toBe(4);
    expect(jumpResult.error?.message).toBe("No label called 'inner' in this recipe.");

    const condResult = await bake(
      'a\nb',
      recipe(
        'fork',
        ['label', { Name: 'inner' }],
        'to-base64',
        'merge',
        ['conditional-jump', { Pattern: '.', Label: 'inner', 'Maximum jumps': 1 }],
      ),
    );
    expect(condResult.error?.stepIndex).toBe(4);
    expect(condResult.error?.message).toBe("No label called 'inner' in this recipe.");
  });

  it('does not resolve a Jump to a label inside a Subsection block', async () => {
    const result = await bake(
      'a b',
      recipe(
        ['subsection', { Pattern: '[a-z]+' }],
        ['label', { Name: 'inner' }],
        'to-upper-case',
        'merge',
        ['jump', { Label: 'inner', 'Maximum jumps': 1 }],
      ),
    );
    expect(result.error?.stepIndex).toBe(4);
    expect(result.error?.message).toBe("No label called 'inner' in this recipe.");
  });

  it('skips inner block labels and resolves a same-named label in the outer scope', async () => {
    const out = await run(
      'a\nb',
      'fork',
      ['label', { Name: 'loop' }],
      'to-upper-case',
      'merge',
      ['label', { Name: 'loop' }],
      'to-base64',
      ['jump', { Label: 'loop', 'Maximum jumps': 1 }],
    );
    expect(out).toBe(btoa(btoa('A\nB')));
  });

  it('enforces label scoping across nested blocks', async () => {
    const crossScope = await bake(
      'a,b\nc,d',
      recipe(
        ['fork', { 'Ignore errors': false }],
        ['fork', { 'Split on': ',', 'Join with': ',', 'Ignore errors': false }],
        ['label', { Name: 'deep' }],
        'to-upper-case',
        'merge',
        ['jump', { Label: 'deep', 'Maximum jumps': 1 }],
        'merge',
      ),
    );
    expect(crossScope.error?.stepIndex).toBe(5);
    expect(crossScope.error?.message).toBe("No label called 'deep' in this recipe.");

    const innerLoop = await run(
      'YUdWc2JHOD0=,ZDI5eWJHUT0=\nYUdWc2JHOD0=,ZDI5eWJHUT0=',
      'fork',
      ['fork', { 'Split on': ',', 'Join with': ',' }],
      ['label', { Name: 'deep' }],
      'from-base64',
      ['conditional-jump', { Pattern: '^[A-Za-z0-9+/=]+$', Label: 'deep', 'Maximum jumps': 1 }],
      'merge',
      'merge',
    );
    expect(innerLoop).toBe('hello,world\nhello,world');
  });

  it('does not let a stray Merge expose labels inside a following Fork block', async () => {
    const result = await bake(
      'a\nb',
      recipe(
        'merge',
        'fork',
        ['label', { Name: 'inner' }],
        'to-upper-case',
        'merge',
        ['jump', { Label: 'inner', 'Maximum jumps': 1 }],
      ),
    );
    expect(result.error?.stepIndex).toBe(5);
    expect(result.error?.message).toBe("No label called 'inner' in this recipe.");
  });

  it('follows findMerge disabled-step rules when scanning for labels', async () => {
    const r = recipe(
      'fork',
      ['label', { Name: 'top' }],
      'to-upper-case',
      'merge',
      ['jump', { Label: 'top', 'Maximum jumps': 1 }],
    );
    r.steps[0]!.disabled = true;

    const result = await bake('a', r);
    expect(result.error).toBeUndefined();
    expect(result.output).toBe('A');
  });
});

describe('inert steps', () => {
  it('passes through comments, labels and stray merges', async () => {
    expect(
      await run('hello', ['comment', { Text: 'why this exists' }], 'merge', ['label', { Name: 'a' }]),
    ).toBe('hello');
  });

  it('respects a disabled flow-control step', async () => {
    const r = recipe('fork', 'from-base64');
    r.steps[0]!.disabled = true;
    const result = await bake('aGVsbG8=\nd29ybGQ=', r);
    expect(result.output === '' || !result.output.includes('\n')).toBe(true);
  });
});

describe('bounds', () => {
  const lines = (count: number) => Array.from({ length: count }, (_, i) => `x${i}`).join('\n');
  const words = (count: number) => Array.from({ length: count }, (_, i) => `x${i}`).join(' ');

  it('fails fast on a fork over a very large number of pieces instead of dropping them', async () => {
    const started = Date.now();
    const result = await bake(lines(5000), recipe('fork', 'to-upper-case'));
    expect(Date.now() - started).toBeLessThan(20000);
    expect(result.error).toEqual({
      stepIndex: 0,
      message: 'Fork split the input into 5000 pieces, more than the limit of 2000.',
    });
    expect(result.output).toBe('');
  }, 30000);

  it('forks exactly 2000 pieces and keeps every one', async () => {
    expect(await run(lines(2000), 'fork', 'to-upper-case')).toBe(lines(2000).toUpperCase());
  });

  it('fails a fork of 2001 pieces even when it ignores errors', async () => {
    const result = await bake(lines(2001), recipe(['fork', { 'Ignore errors': true }], 'to-upper-case'));
    expect(result.error).toEqual({
      stepIndex: 0,
      message: 'Fork split the input into 2001 pieces, more than the limit of 2000.',
    });
  });

  it('converts exactly 2000 subsection matches and keeps every one', async () => {
    expect(await run(words(2000), ['subsection', { Pattern: 'x\\d+' }], 'to-upper-case')).toBe(
      words(2000).toUpperCase(),
    );
  });

  it('fails a subsection of 2001 matches even when it ignores errors', async () => {
    const result = await bake(
      words(2001),
      recipe(['subsection', { Pattern: 'x\\d+', 'Ignore errors': true }], 'to-upper-case'),
    );
    expect(result.error).toEqual({
      stepIndex: 0,
      message: 'Subsection matched more than the limit of 2000 sections.',
    });
    expect(result.output).toBe('');
  });

  it('reports an inner fork overflow through an outer fork that ignores errors', async () => {
    const result = await bake(
      `a;${lines(2001).replace(/\n/g, ',')}`,
      recipe(
        ['fork', { 'Split on': ';', 'Ignore errors': true }],
        ['fork', { 'Split on': ',', 'Ignore errors': true }],
        'to-upper-case',
        'merge',
        'merge',
      ),
    );
    expect(result.error?.stepIndex).toBe(1);
    expect(result.error?.message).toBe(
      'Fork split the input into 2001 pieces, more than the limit of 2000.',
    );
  });

  it('reports an inner subsection overflow through an outer subsection that ignores errors', async () => {
    const result = await bake(
      `[${words(2001)}]`,
      recipe(
        ['subsection', { Pattern: '\\[[^\\]]*\\]', 'Ignore errors': true }],
        ['subsection', { Pattern: 'x\\d+', 'Ignore errors': true }],
        'to-upper-case',
        'merge',
        'merge',
      ),
    );
    expect(result.error?.stepIndex).toBe(1);
    expect(result.error?.message).toBe('Subsection matched more than the limit of 2000 sections.');
  });

  it('still ignores an ordinary branch error next to a fork that stays within the limit', async () => {
    const out = await run(`6869\nZZ\n${lines(1998)}`, 'fork', 'from-hex');
    expect(out.split('\n')[0]).toBe('hi');
    expect(out.split('\n')[1]).toBe('ZZ');
  });

  it('never rejects, whatever the recipe does', async () => {
    const nasty: Recipe[] = [
      recipe('merge', 'merge', 'merge'),
      recipe('fork'),
      recipe('subsection'),
      recipe(['subsection', { Pattern: '(' }]),
      recipe(['register', { Pattern: '[' }]),
      recipe(['conditional-jump', { Pattern: '(((' }]),
    ];
    for (const r of nasty) {
      const result = await bake('some input', r);
      expect(typeof result.output).toBe('string');
    }
  });
});

describe('return', () => {
  it('ends the recipe, so later operations never run', async () => {
    expect(await run('aGVsbG8=', 'from-base64', 'return', 'to-hex')).toBe('hello');
  });

  it('unwinds out of a fork rather than being swallowed as an error', async () => {
    const result = await bake('aGVsbG8=\nd29ybGQ=', recipe('fork', 'from-base64', 'return'));
    expect(result.error).toBeUndefined();
    expect(renderText(result.output)).toBe('hello');
  });

  it('returns nothing when it is the only step', async () => {
    expect(await run('untouched', 'return')).toBe('untouched');
  });
});

describe('magic', () => {
  it('finds a multi-step chain and names every step of it', async () => {
    const nested = await run('the quick brown fox jumps over the lazy dog', 'gzip', 'to-base64');
    const report = await run(nested, ['magic', { Depth: 3 }]);
    expect(report).toMatch(/gzip/i);
    expect(report).toContain('Base64');
    expect(report).toContain('the quick brown fox');
  }, 30000);

  it('keeps only the chains matching a crib', async () => {
    const nested = await run('user=administrator', 'to-base64');
    expect(await run(nested, ['magic', { Crib: 'administrator' }])).toContain('administrator');

    const missing = await run(nested, ['magic', { Crib: 'not-in-there' }]);
    expect(missing).toContain('no readable decoding');
  }, 30000);

  it('says so plainly when nothing decodes', async () => {
    const report = await run('just some ordinary english words here', ['magic', { Depth: 2 }]);
    expect(report).toMatch(/no readable decoding|Magic searched/);
  }, 30000);

  it('refuses empty input rather than reporting an empty search', async () => {
    const result = await bake('   ', recipe('magic'));
    expect(result.error?.message).toMatch(/needs some input/);
  });
});
