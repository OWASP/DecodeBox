import { describe, expect, it } from 'vitest';
import { OPERATIONS } from '../../src/engine/operations/index';
import { renderText } from '../../src/engine/core/bytes';


const BS = String.fromCharCode(92);
const TAB = String.fromCharCode(9);
const LF = String.fromCharCode(10);
const NBSP = String.fromCharCode(160);

const byId = new Map(OPERATIONS.map((o) => [o.id, o]));

function run(id: string, input: string, over: Record<string, string | number | boolean> = {}) {
  const op = byId.get(id);
  if (!op) throw new Error(`no such operation: ${id}`);
  const result = op.run(
    input,
    op.args.map((a) => (a.name in over ? { ...a, value: over[a.name]! } : { ...a })),
  );
  if (typeof result !== 'string') throw new Error(`${id} is asynchronous`);
  return result;
}

describe('escaping unicode', () => {
  it('writes the escape syntax it is asked for', () => {
    expect(run('escape-unicode', 'café')).toBe(`caf${BS}u00e9`);
    expect(run('escape-unicode', 'café', { Prefix: '%u' })).toBe('caf%u00e9');
    expect(run('escape-unicode', 'café', { Prefix: 'U+' })).toBe('cafU+00e9');
  });

  it('terminates an HTML entity and nothing else', () => {
    expect(run('escape-unicode', 'café', { Prefix: '&#x' })).toBe('caf&#x00e9;');
  });

  it('escapes ASCII only when asked', () => {
    expect(run('escape-unicode', 'Hi')).toBe('Hi');
    expect(run('escape-unicode', 'Hi', { 'Encode all characters': true })).toBe(
      `${BS}u0048${BS}u0069`,
    );
  });

  it('widens a two-digit escape rather than truncating the character', () => {
    expect(run('escape-unicode', '☕', { Prefix: `${BS}x` })).toBe(`${BS}x2615`);
  });

  it('reads every prefix at once by default', () => {
    expect(renderText(run('unescape-unicode', `caf${BS}u00e9`))).toBe('café');
    expect(renderText(run('unescape-unicode', 'caf%u00e9'))).toBe('café');
    expect(renderText(run('unescape-unicode', 'cafU+00e9'))).toBe('café');
  });

  it('leaves the other prefixes alone when narrowed to one', () => {
    expect(run('unescape-unicode', `caf${BS}u00e9`, { Prefix: '%u' })).toBe(`caf${BS}u00e9`);
    expect(run('unescape-unicode', 'caf%u00e9', { Prefix: `${BS}u` })).toBe('caf%u00e9');
  });

  it('round-trips', () => {
    expect(renderText(run('unescape-unicode', run('escape-unicode', 'café ☕')))).toBe('café ☕');
  });
});

describe('HTML entities', () => {
  it('prefers the named entity, and can be told not to', () => {
    expect(run('to-html-entity', '<a>')).toBe('&lt;a&gt;');
    expect(run('to-html-entity', '<a>', { Format: 'Numeric' })).toBe('&#60;a&#62;');
    expect(run('to-html-entity', '<a>', { Format: 'Hex' })).toBe('&#x3c;a&#x3e;');
  });

  it('escapes everything when asked, which is what defeats a naive filter', () => {
    expect(run('to-html-entity', 'Hi', { 'Convert all characters': true })).toBe('&#72;&#105;');
  });

  it('round-trips through From HTML Entity', () => {
    const original = '<a href="x">&';
    expect(run('from-html-entity', run('to-html-entity', original))).toBe(original);
    expect(
      run('from-html-entity', run('to-html-entity', original, { 'Convert all characters': true })),
    ).toBe(original);
  });
});

describe('casing scope', () => {
  it('cases the whole input by default', () => {
    expect(run('to-upper-case', 'hello world. bye')).toBe('HELLO WORLD. BYE');
    expect(run('to-lower-case', 'HELLO')).toBe('hello');
  });

  it('cases each word, sentence or paragraph', () => {
    expect(run('to-upper-case', 'hello world. bye', { Scope: 'Word' })).toBe('Hello World. Bye');
    expect(run('to-upper-case', 'hello world. bye', { Scope: 'Sentence' })).toBe('Hello world. Bye');
    expect(run('to-upper-case', `one two${LF}three`, { Scope: 'Paragraph' })).toBe(
      `One two${LF}Three`,
    );
  });

  it('flattens what was already there, so the scope is the whole answer', () => {
    expect(run('to-upper-case', 'HELLO world', { Scope: 'Word' })).toBe('Hello World');
    expect(run('to-upper-case', 'hello WORLD', { Scope: 'Word' })).toBe('Hello World');
  });
});

describe('removing whitespace', () => {
  it('removes all of it by default', () => {
    expect(run('remove-whitespace', `a b${TAB}c${LF}d`)).toBe('abcd');
  });

  it('keeps what it is told to keep', () => {
    expect(run('remove-whitespace', `a b${TAB}c`, { Spaces: false })).toBe('a bc');
  });

  it('counts the non-breaking space, which is the invisible one', () => {
    expect(run('remove-whitespace', `a${NBSP}b`)).toBe('ab');
  });

  it('can take out the full stops a defanged address uses', () => {
    expect(run('remove-whitespace', '1.2.3.4', { 'Full stops': true })).toBe('1234');
    expect(run('remove-whitespace', '1.2.3.4')).toBe('1.2.3.4');
  });

  it('does nothing at all when nothing is selected', () => {
    expect(
      run('remove-whitespace', 'a b', {
        Spaces: false,
        'Carriage returns': false,
        'Line feeds': false,
        Tabs: false,
        'Form feeds': false,
      }),
    ).toBe('a b');
  });
});

describe('Sort', () => {
  it('keeps Alphabetical as the default and sorts by value only with Numeric selected', () => {
    const input = '10\n2\n1';
    expect(run('sort', input)).toBe('1\n10\n2');
    expect(run('sort', input, { Order: 'Numeric' })).toBe('1\n2\n10');
    expect(run('sort', input, { Order: 'Numeric', Reverse: true })).toBe('10\n2\n1');
  });

  it('preserves the spelling and input order of numeric ties in both directions', () => {
    const input = '02\n10\n2\n1';
    expect(run('sort', input, { Order: 'Numeric' })).toBe('1\n02\n2\n10');
    expect(run('sort', input, { Order: 'Numeric', Reverse: true })).toBe('10\n02\n2\n1');
  });

  it('keeps CRLF separators when the last line moves', () => {
    expect(run('sort', '10\r\n2\r\n1', { Order: 'Numeric' })).toBe('1\r\n2\r\n10');
  });

  it('keeps blank and non-numeric lines after the numbers in their original order', () => {
    const input = '12px\n\n 2.5 \ntext\n0\n \t\n-1';
    const rest = '12px\n\ntext\n \t';
    expect(run('sort', input, { Order: 'Numeric' })).toBe('-1\n0\n 2.5 \n' + rest);
    expect(run('sort', input, { Order: 'Numeric', Reverse: true })).toBe(' 2.5 \n0\n-1\n' + rest);
  });

  it('orders adjacent large offsets exactly in both directions', () => {
    const lo = '9007199254740992';
    const hi = '9007199254740993';
    const args = { Order: 'Numeric' };
    const asc = ['-' + hi, '-' + lo, lo, hi].join('\n');
    const desc = [hi, lo, '-' + lo, '-' + hi].join('\n');
    expect(run('sort', desc, args)).toBe(asc);
    expect(run('sort', asc, { ...args, Reverse: true })).toBe(desc);
  });

  it('compares integers, decimals and exponents exactly while keeping true ties stable', () => {
    const ties = '9.007199254740992e15\n0x20000000000000';
    const middle = '9007199254740992.5';
    const high = '9007199254740993';
    const asc = [ties, middle, high].join('\n');
    const desc = [high, middle, ties].join('\n');
    expect(run('sort', desc, { Order: 'Numeric' })).toBe(asc);
    expect(run('sort', asc, { Order: 'Numeric', Reverse: true })).toBe(desc);
  });

  it('handles signed zero, very small and large values, and incomplete numbers', () => {
    const input = '1e500\n.\n-0\n1e-500\n+0.0\n-2e500\n-.5\n1e\n0e9\n+';
    expect(run('sort', input, { Order: 'Numeric' })).toBe(
      '-2e500\n-.5\n-0\n+0.0\n0e9\n1e-500\n1e500\n.\n1e\n+',
    );
  });
});

describe('Count occurrences', () => {
  it.each(['Simple string', 'Regex'])('ignores case only when enabled in %s mode', (type) => {
    const input = 'Error error ERROR';
    const args = { Search: 'error', Type: type };
    expect(run('count-occurrences', input, args)).toBe('1');
    expect(run('count-occurrences', input, { ...args, 'Case insensitive': true })).toBe('3');
  });

  it('keeps dots literal in case-insensitive Simple string searches', () => {
    const input = 'A.B a.b axb';
    const args = { Search: 'a.b', 'Case insensitive': true };
    expect(run('count-occurrences', input, { ...args, Type: 'Simple string' })).toBe('2');
    expect(run('count-occurrences', input, { ...args, Type: 'Regex' })).toBe('3');
  });
});

describe('unique', () => {
  it('splits on the delimiter it is given', () => {
    expect(run('unique', `a${LF}b${LF}a`)).toBe(`a${LF}b`);
    expect(run('unique', 'a,b,a', { Delimiter: 'Comma' })).toBe('a,b');
  });

  it('counts occurrences the way uniq -c does', () => {
    expect(run('unique', `a${LF}b${LF}a`, { 'Display count': true })).toBe(`2 a${LF}1 b`);
  });
});

describe('byte listings', () => {
  it('writes the delimiter it is given', () => {
    expect(run('to-binary', 'Hi', { Delimiter: 'Comma' })).toBe('01001000,01101001');
    expect(run('to-hex-latin1', 'Hi', { Delimiter: 'Space', Uppercase: true })).toBe('48 69');
    expect(run('to-octal', 'Hi', { 'Pad to three digits': true })).toBe('110 151');
  });

  it('handles seven-bit ASCII listings, which are common and not bytes', () => {
    expect(run('to-binary', 'Hi', { 'Byte length': 7 })).toBe('1001000 1101001');
    expect(run('from-binary', '1001000 1101001', { 'Byte length': 7 })).toBe('Hi');
  });

  it('round-trips binary at the default width', () => {
    expect(run('from-binary', run('to-binary', 'Hi'))).toBe('Hi');
  });

  it('reads signed byte listings, which is how Java and C# dump them', () => {
    expect(run('to-decimal', String.fromCharCode(255), { 'Support signed values': true })).toBe(
      '-1',
    );
    expect(run('from-decimal', '-1', { 'Support signed values': true })).toBe(
      String.fromCharCode(255),
    );
  });

  it('still refuses a negative value when signed values are off', () => {
    expect(() => run('from-decimal', '-1')).toThrow();
  });

  it('decodes a listing whatever separates it', () => {
    expect(run('from-octal', '110,151')).toBe('Hi');
    expect(run('from-octal', '110 151')).toBe('Hi');
    expect(run('from-octal', `110;151`)).toBe('Hi');
  });
});

describe('line numbers', () => {
  it('starts where an excerpt actually starts', () => {
    expect(run('add-line-numbers', `a${LF}b`, { 'Start at': 998 })).toBe(`998 a${LF}999 b`);
  });

  it('widens for the last number, not the count', () => {
    expect(run('add-line-numbers', `a${LF}b${LF}c`, { 'Start at': 998 })).toContain('1000 c');
  });

  it('takes the separator it is given', () => {
    expect(run('add-line-numbers', 'a', { Separator: ': ' })).toBe('1: a');
    expect(run('add-line-numbers', `a${LF}b`, { 'Pad with zeros': true, 'Start at': 9 })).toBe(
      `09 a${LF}10 b`,
    );
  });
});

describe('Extract email addresses', () => {
  it('keeps a leading plus on a standalone address', () => {
    expect(run('extract-emails', '+tag@example.org')).toBe('+tag@example.org');
  });

  it('keeps leading and internal plus signs in prose without trailing punctuation', () => {
    const input = 'Contact +tag@example.org, or try user+tag@example.org.';
    expect(run('extract-emails', input)).toBe('+tag@example.org\nuser+tag@example.org');
  });

  it('removes only exact duplicates when Unique is enabled', () => {
    const distinct = '+tag@example.org\ntag@example.org';
    const input = distinct + '\n+tag@example.org';
    expect(run('extract-emails', input, { Unique: true })).toBe(distinct);
    expect(run('extract-emails', input, { Unique: false })).toBe(input);
  });
});

describe('defanging', () => {
  it('defangs everything by default', () => {
    expect(run('defang', 'http://bad.example.com/x')).toBe('hxxp[://]bad[.]example[.]com/x');
  });

  it('leaves alone what it is told to leave alone', () => {
    expect(run('defang', 'mail@bad.example.com', { 'At signs': false })).toBe(
      'mail@bad[.]example[.]com',
    );
    expect(run('defang', 'http://x.com', { Dots: false })).toBe('hxxp[://]x.com');
  });

  it('round-trips through refang in every bracket style', () => {
    const original = 'http://bad.example.com/x?a=1';
    for (const style of ['Square', 'Round', 'Curly']) {
      expect(run('refang', run('defang', original, { 'Bracket style': style }))).toBe(original);
    }
  });
});

describe('CIDR', () => {
  it('summarises by default', () => {
    expect(run('cidr-range', '10.0.0.0/30')).toContain('Netmask:    255.255.255.252');
  });

  it('lists the addresses when asked, which is what feeds the next step', () => {
    expect(run('cidr-range', '10.0.0.0/30', { Output: 'List every address' })).toBe(
      ['10.0.0.0', '10.0.0.1', '10.0.0.2', '10.0.0.3'].join(LF),
    );
    expect(run('cidr-range', '10.0.0.0/30', { Output: 'List usable hosts' })).toBe(
      ['10.0.0.1', '10.0.0.2'].join(LF),
    );
  });

  it('refuses to enumerate a block that would fill the window', () => {
    expect(() => run('cidr-range', '10.0.0.0/8', { Output: 'List every address' })).toThrow(
      /above the limit/,
    );
  });
});

describe('haversine', () => {
  it('converts rather than making you convert', () => {
    const london = '51.487263,-0.124323, 38.9517,-77.1467';
    expect(run('haversine-distance', london, { Units: 'Kilometres', 'Decimal places': 1 })).toBe(
      '5902.5',
    );
    expect(run('haversine-distance', london, { Units: 'Nautical miles', 'Decimal places': 0 })).toBe(
      '3187',
    );
  });

  it('stays a bare number, so it can feed the next step', () => {
    expect(run('haversine-distance', '0,0, 0,1', { Units: 'Kilometres' })).toMatch(/^[\d.]+$/);
  });
});


  describe('defang mid-line urls', () => { it('defangs http and https in the middle of a line', () => {
    expect(run('defang', 'Visit https://evil.example/payload')).toBe(
      'Visit hxxps[://]evil[.]example/payload',
    );
    expect(
      run('defang', 'See http://a.example and https://b.example now'),
    ).toBe('See hxxp[://]a[.]example and hxxps[://]b[.]example now');
    expect(run('defang', 'url=https://evil.example')).toBe(
      'url=hxxps[://]evil[.]example',
    );
  });

  it('does not change httpbin or plain http words', () => {
    expect(run('defang', 'httpbin uses http and https words')).toBe(
      'httpbin uses http and https words',
    );
  });

  it('defangs mid-line urls with every bracket style', () => {
    for (const [style, open, close] of [
      ['Square', '[', ']'],
      ['Round', '(', ')'],
      ['Curly', '{', '}'],
    ] as const) {
      expect(
        run('defang', 'Visit https://evil.example', {
          'Bracket style': style,
        }),
      ).toBe(`Visit hxxps${open}://${close}evil${open}.${close}example`);
    }
    expect(run('defang', 'Visit https[://]evil.example')).toBe(
      'Visit hxxps[://]evil[.]example',
    );
  });

  it('keeps the http and separator toggles independent mid-line', () => {
    expect(
      run('defang', 'Visit https://evil.example', {
        'Scheme separators': false,
      }),
    ).toBe('Visit hxxps://evil[.]example');
    expect(
      run('defang', 'Visit https://evil.example', {
        'http and https': false,
      }),
    ).toBe('Visit https[://]evil[.]example');
  });
});describe('JSON number precision', () => {
  const ids = '[9223372036854775807,[-9223372036854775809,"9223372036854775807"]]';
  const input = `{"z": ${ids}, "a": 1.2300e+40}`;

  it('minifies without rounding or quoting numbers', () => {
    expect(run('json-minify', input)).toBe(`{"z":${ids},"a":1.2300e+40}`);
  });

  it('keeps exact digits with custom indentation', () => {
    expect(run('json-beautify', ids, { Indent: 1 })).toBe(`[
 9223372036854775807,
 [
  -9223372036854775809,
  "9223372036854775807"
 ]
]`);
  });

  it('keeps numbers with their keys in either sort order', () => {
    expect(run('sort-json-keys', input, { Indent: 0 })).toBe(`{"a":1.2300e+40,"z":${ids}}`);
    expect(run('sort-json-keys', input, { Indent: 0, Order: 'Descending' })).toBe(
      `{"z":${ids},"a":1.2300e+40}`,
    );
  });

  it('distinguishes numeric keys, escaped quotes and number tokens', () => {
    const text = String.raw`{"0":"\"123\"","1":[-0,1e400,0.10000000000000001]}`;
    expect(run('json-minify', text)).toBe(text);
  });

  for (const id of ['json-beautify', 'sort-json-keys']) {
    it.each([
      '{"id":9223372036854775807 "active":true}',
      '[1234567890123456789, 0.000000000001e-3,]',
      '{"a":1,\n "b":[2,9223372036854775807,"c" 0]}',
    ])(id + ' reports the original JSON error for %s', (input) => {
      // Use this runtime's diagnostic rather than hard-coding a parser-specific offset.
      try {
        JSON.parse(input);
      } catch (error) {
        expect(error).toBeInstanceOf(SyntaxError);
        expect(() => run(id, input)).toThrow('Not valid JSON: ' + (error as Error).message);
        return;
      }
      throw new Error('Expected invalid JSON');
    });
  }

  it.each(['json-minify', 'json-beautify', 'sort-json-keys'])('rejects malformed numbers in %s', (id) => {
    expect(() => run(id, '[01]')).toThrow('Not valid JSON');
    expect(() => run(id, '[1e]')).toThrow('Not valid JSON');
  });
});

describe('sorting JSON keys', () => {
  it('sorts both ways', () => {
    expect(run('sort-json-keys', '{"b":1,"a":2}', { Indent: 0 })).toBe('{"a":2,"b":1}');
    expect(run('sort-json-keys', '{"b":1,"a":2}', { Indent: 0, Order: 'Descending' })).toBe(
      '{"b":1,"a":2}',
    );
  });

  it('can write one line, which is what a canonical-form checksum needs', () => {
    expect(run('sort-json-keys', '{"b":1,"a":{"d":1,"c":2}}', { Indent: 0 })).toBe(
      '{"a":{"c":2,"d":1},"b":1}',
    );
  });
});

describe('radix alphabets', () => {
  const payload = 'The quick brown fox';

  it('round-trips every Base58 alphabet', () => {
    for (const alphabet of ['Bitcoin (and IPFS)', 'Ripple', 'Flickr']) {
      expect(run('from-base58', run('to-base58', payload, { Alphabet: alphabet }), { Alphabet: alphabet })).toBe(
        payload,
      );
    }
  });

  it('produces different text for different Base58 alphabets', () => {
    const bitcoin = run('to-base58', payload, { Alphabet: 'Bitcoin (and IPFS)' });
    const ripple = run('to-base58', payload, { Alphabet: 'Ripple' });
    expect(bitcoin).not.toBe(ripple);
    expect(bitcoin).toHaveLength(ripple.length);
  });

  it('keeps Bitcoin as the default, so old recipes are unchanged', () => {
    expect(run('to-base58', payload)).toBe(run('to-base58', payload, { Alphabet: 'Bitcoin (and IPFS)' }));
  });

  it('round-trips every Base62 alphabet', () => {
    for (const alphabet of ['0-9A-Za-z', '0-9a-zA-Z', 'A-Za-z0-9', 'a-zA-Z0-9']) {
      expect(run('from-base62', run('to-base62', payload, { Alphabet: alphabet }), { Alphabet: alphabet })).toBe(
        payload,
      );
    }
  });

  it('round-trips every Base85 alphabet', () => {
    for (const alphabet of ['Ascii85 (standard)', 'Z85', 'RFC 1924 (IPv6)']) {
      expect(run('from-base85', run('to-base85', payload, { Alphabet: alphabet }), { Alphabet: alphabet })).toBe(
        payload,
      );
    }
  });

  it('uses the z shorthand only where it exists', () => {
    const zeros = String.fromCharCode(0, 0, 0, 0);
    expect(run('to-base85', zeros)).toBe('z');
    expect(run('to-base85', zeros, { Alphabet: 'Z85' })).not.toContain('z');
    expect(run('from-base85', run('to-base85', zeros, { Alphabet: 'Z85' }), { Alphabet: 'Z85' })).toBe(
      zeros,
    );
  });
});

describe('hexdump', () => {
  it('takes the width it is given', () => {
    const dump = run('to-hexdump', 'abcdefgh', { 'Bytes per line': 4 });
    expect(dump.split(LF)).toHaveLength(2);
    expect(dump.split(LF)[0]).toBe('00000000  61 62 63 64  |abcd|');
  });

  it('uppercases the offsets as well as the bytes', () => {
    expect(run('to-hexdump', String.fromCharCode(255), { 'Uppercase hex': true })).toContain('FF');
  });

  it('can print the trailing length line xxd writes', () => {
    const dump = run('to-hexdump', 'abc', { 'Include final length': true });
    expect(dump.split(LF).at(-1)).toBe('00000003');
  });

  it('round-trips at any width', () => {
    for (const width of [1, 4, 16, 32]) {
      expect(run('from-hexdump', run('to-hexdump', 'hello world', { 'Bytes per line': width }))).toBe(
        'hello world',
      );
    }
  });

  it('round-trips single and multi-line dumps with Include final length on and off', () => {
    for (const includeLength of [false, true]) {
      expect(
        run('to-hex', run('from-hexdump', run('to-hexdump', 'A', { 'Include final length': includeLength }))),
      ).toBe('41');

      const multiLine = 'hello world, this spans multiple lines';
      expect(
        run(
          'from-hexdump',
          run('to-hexdump', multiLine, { 'Bytes per line': 16, 'Include final length': includeLength }),
        ),
      ).toBe(multiLine);
    }
  });

  it('preserves standalone eight-digit hex values as data', () => {
    expect(run('to-hex', run('from-hexdump', '00000001'))).toBe('00 00 00 01');
    expect(run('to-hex', run('from-hexdump', 'deadbeef'))).toBe('de ad be ef');
  });

  it('only removes a final offset matching the end of the formatted data', () => {
    const row = '00000000  41  |A|\n';
    const hex = (tail: string) => run('to-hex', run('from-hexdump', row + tail));
    expect(hex('00000001')).toBe('41');
    expect(hex('deadbeef')).toBe('41 de ad be ef');
    expect(hex('00000002')).toBe('41 00 00 00 02');
    expect(hex('1234')).toBe('41 12 34');
    expect(hex('0001')).toBe('41 00 01');
    expect(() => hex('12345')).toThrow(/odd digit count/);
  });

  it('uses the starting offset and accepts CRLF, uppercase and trailing blank lines', () => {
    const dump = '000000F8: 4142\r\n000000fa: 43\r\n  000000FB  \r\n\r\n';
    expect(run('from-hexdump', dump)).toBe('ABC');
    expect(run('to-hex', run('from-hexdump', '00000000'))).toBe('00 00 00 00');
    expect(run('to-hex', run('from-hexdump', '  deadbeef  \r\n'))).toBe('de ad be ef');
  });

  it('preserves a bare hex line after mixed data or discontinuous offsets', () => {
    const row = '00000000  41  |A|\n';
    expect(run('to-hex', run('from-hexdump', row + '42 43\n00000003'))).toBe('41 42 43 00 00 00 03');
    const gap = row + '00000004  42  |B|\n00000005';
    expect(run('to-hex', run('from-hexdump', gap))).toBe('41 42 00 00 00 05');
  });
});

describe('morse', () => {
  it('writes the default convention', () => {
    expect(run('to-morse', 'SOS HI')).toBe('... --- ... / .... ..');
  });

  it('round-trips every symbol format', () => {
    const cases: [string, string][] = [
      ['Dash/Dot', 'Dash is long'],
      ['Dot/Dash', 'Dot is long'],
      ['Underscore/Full stop', 'Dash is long'],
      ['Long/Short', 'Dash is long'],
    ];
    for (const [format, symbols] of cases) {
      expect(run('from-morse', run('to-morse', 'SOS', { Format: format }), { Symbols: symbols })).toBe(
        'SOS',
      );
    }
  });

  it('swaps the symbols in one pass', () => {
    expect(run('to-morse', 'SOS', { Format: 'Dot/Dash' })).toBe('--- ... ---');
  });

  it('round-trips every letter delimiter', () => {
    for (const delimiter of ['Space', 'Comma', 'Semi-colon']) {
      expect(run('from-morse', run('to-morse', 'HI', { 'Letter delimiter': delimiter }))).toBe('HI');
    }
  });

  it('round-trips every word delimiter', () => {
    for (const delimiter of ['Forward slash', 'Backslash', 'Line feed']) {
      expect(run('from-morse', run('to-morse', 'HI OK', { 'Word delimiter': delimiter }))).toBe(
        'HI OK',
      );
    }
  });

  it('offers no letter delimiter that a word break also uses', () => {
    const op = byId.get('to-morse');
    const letter = op?.args.find((a) => a.name === 'Letter delimiter');
    const word = op?.args.find((a) => a.name === 'Word delimiter');
    const overlap = (letter?.options ?? []).filter((o) => (word?.options ?? []).includes(o));
    expect(overlap).toEqual([]);
  });
});

describe('entropy', () => {
  it('gives a bare number when that is what feeds the next step', () => {
    expect(run('entropy', 'hello world', { Visualisation: 'Number only' })).toMatch(/^\d\.\d{4}$/);
  });

  it('draws a scale against the fixed maximum of eight', () => {
    const scale = run('entropy', 'hello world', { Visualisation: 'Scale' });
    expect(scale).toMatch(/^0 \[[#-]{24}\] 8/);
  });

  it('measures per block, which is what finds an encrypted region', () => {
    const flat = run('entropy', 'a'.repeat(600), { Visualisation: 'Per block', 'Block size': 256 });
    const lines = flat.split(LF).filter((l) => l.startsWith('0x'));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('0.000');
  });

  it('states the ceiling, because a small block cannot reach eight', () => {
    expect(run('entropy', 'x'.repeat(128), { Visualisation: 'Per block', 'Block size': 64 })).toContain(
      'ceiling 6.00 bits',
    );
  });

  it('refuses a block size larger than the input rather than reporting nothing', () => {
    expect(() => run('entropy', 'short', { Visualisation: 'Per block', 'Block size': 256 })).toThrow(
      /shorter than one/,
    );
  });
});

describe('minifiers', () => {
  it('still refuses invalid JSON by default', () => {
    expect(() => run('json-minify', '{ "a": 1, }')).toThrow();
  });

  it('can compact invalid JSON without claiming it is valid', () => {
    expect(run('json-minify', '{ "a": 1, }', { 'On invalid JSON': 'Strip whitespace anyway' })).toBe(
      '{"a":1,}',
    );
  });

  it('leaves whitespace inside strings alone when stripping', () => {
    expect(
      run('json-minify', '{ "a b": "c d" }', { 'On invalid JSON': 'Strip whitespace anyway' }),
    ).toBe('{"a b":"c d"}');
  });

  it('keeps XML comments unless told otherwise', () => {
    expect(run('xml-minify', '<a> <!-- x --> <b/> </a>')).toBe('<a><!-- x --><b/></a>');
    expect(run('xml-minify', '<a> <!-- x --> <b/> </a>', { 'Preserve comments': false })).toBe(
      '<a><b/></a>',
    );
  });
});

describe('query strings', () => {
  it('sorts when asked, so two captures can be compared', () => {
    expect(run('parse-query-string', 'b=2&a=1', { 'Sort by name': true })).toBe('a  1' + LF + 'b  2');
  });

  it('keeps repeated names as an array rather than losing one', () => {
    expect(JSON.parse(run('parse-query-string', 'a=1&a=2&b=3', { Output: 'JSON' }))).toEqual({
      a: ['1', '2'],
      b: '3',
    });
  });

  it('writes one pair per line for feeding onwards', () => {
    expect(run('parse-query-string', 'b=2&a=1', { Output: 'One per line' })).toBe('b=2' + LF + 'a=1');
  });
});

describe('embedded file scan', () => {
  it('can skip the signature at offset zero, which is the file itself', () => {
    const png = String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) + 'x'.repeat(32);
    expect(run('scan-embedded-files', png)).toContain('0x00000000');
    expect(run('scan-embedded-files', png, { 'Ignore the first byte': true })).not.toContain(
      '0x00000000',
    );
  });
});

describe('A1Z26', () => {
  it('round-trips every delimiter', () => {
    for (const delimiter of ['Space', 'Comma', 'Hyphen', 'Line feed']) {
      expect(run('a1z26-decode', run('a1z26-encode', 'HI OK', { Delimiter: delimiter }))).toBe(
        'HI OK',
      );
    }
  });

  it('writes the delimiter it was given', () => {
    expect(run('a1z26-encode', 'HI', { Delimiter: 'Hyphen' })).toBe('8-9');
  });
});

describe('parse timestamp', () => {
  it('shows every plausible reading when the unit is not known', () => {
    expect(run('parse-timestamp', '1700000000')).toContain('As seconds:');
  });

  it('converts rather than reporting, once the unit is named', () => {
    const expected = '2023-11-14T22:13:20.000Z';
    expect(run('parse-timestamp', '1700000000', { Units: 'Seconds' })).toBe(expected);
    expect(run('parse-timestamp', '1700000000000', { Units: 'Milliseconds' })).toBe(expected);
    expect(run('parse-timestamp', '1700000000000000', { Units: 'Microseconds' })).toBe(expected);
    expect(run('parse-timestamp', '1700000000000000000', { Units: 'Nanoseconds' })).toBe(expected);
  });
});

describe('parse date and time', () => {
  it('reads an unzoned timestamp as UTC by default', () => {
    expect(run('parse-datetime', '2023-11-14 22:13:20')).toContain('14 Nov 2023 22:13:20 GMT');
  });

  it('can be told to read it as local time instead', () => {
    const local = run('parse-datetime', '2023-11-14 22:13:20', { Assume: 'Local time' });
    const utc = run('parse-datetime', '2023-11-14 22:13:20');
    if (new Date().getTimezoneOffset() !== 0) expect(local).not.toBe(utc);
  });

  it('never overrides a zone the string already carries', () => {
    expect(run('parse-datetime', '2023-11-14T22:13:20Z')).toContain('14 Nov 2023 22:13:20 GMT');
    expect(run('parse-datetime', '2023-11-14T22:13:20+05:30')).toContain(
      '14 Nov 2023 16:43:20 GMT',
    );
    expect(run('parse-datetime', '2023-11-14T22:13:20Z', { Assume: 'Local time' })).toContain(
      '22:13:20 GMT',
    );
  });
});

describe('detect file type', () => {
  const png = String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) + 'x'.repeat(20);

  it('reports by default', () => {
    expect(run('detect-file-type', png)).toContain('Extension:');
  });

  it('gives a bare extension for feeding a filename', () => {
    expect(run('detect-file-type', png, { Output: 'Extension only' })).toBe('png');
  });

  it('refuses rather than returning an empty extension for an unknown file', () => {
    expect(() => run('detect-file-type', 'x'.repeat(40), { Output: 'Extension only' })).toThrow();
  });
});

describe('gzip headers', () => {
  async function gzip(input: string, over: Record<string, string | number | boolean> = {}) {
    const op = byId.get('gzip')!;
    return String(
      await op.run(
        input,
        op.args.map((a) => (a.name in over ? { ...a, value: over[a.name]! } : { ...a })),
      ),
    );
  }
  const codes = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

  it('writes no optional fields by default', () => {
    return gzip('hello world').then((out) => {
      expect(codes(out)[3]).toBe(0);
    });
  });

  it('sets the FNAME and FCOMMENT flags when given them', async () => {
    const out = await gzip('hello world', { Filename: 'update.sh', Comment: 'ok' });
    expect(codes(out)[3]).toBe(0x18);
    expect(out.slice(10, 20)).toBe('update.sh' + String.fromCharCode(0));
  });

  it('still produces something gunzip reads', async () => {
    const out = await gzip('hello world', { Filename: 'update.sh', Comment: 'ok' });
    const gunzip = byId.get('gunzip')!;
    expect(await gunzip.run(out, [])).toBe('hello world');
  });

  it('stores a timestamp little-endian, as RFC 1952 says', async () => {
    const out = await gzip('x', { 'Modification time': 'Unix timestamp', Timestamp: 1700000000 });
    const b = codes(out);
    expect(((b[4]! | (b[5]! << 8) | (b[6]! << 16) | (b[7]! << 24)) >>> 0)).toBe(1700000000);
  });
});

describe('file signatures', () => {
  const png = String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) + 'x'.repeat(30);

  it('names the kind a signature belongs to', () => {
    expect(run('detect-file-type', png, { Output: 'Kind only' })).toBe('Images');
  });

  it('filters a carve to one kind', () => {
    expect(run('scan-embedded-files', png, { 'Only this kind': 'Images' })).toContain('1 signature');
    expect(run('scan-embedded-files', png, { 'Only this kind': 'Archives' })).toBe(
      '(no file signatures found)',
    );
  });
});

describe('Extract strings', () => {
  const le = (text: string) => Buffer.from(text, 'utf16le').toString('latin1');
  const extract = (input: string, min = 4, alignment = 'Auto') =>
    renderText(run('strings', input, {
      Encoding: 'UTF-16LE', 'Minimum length': min, 'Byte Alignment': alignment,
    }));
  const none = '(no printable runs found)';

  it('keeps ASCII defaults, formatting and recipes without Encoding', () => {
    const input = 'abc\0ABCD\x7e\x7fABCD\0' + le('Hello');
    expect(run('strings', input)).toBe('ABCD~\nABCD');
    expect(byId.get('strings')!.run(input, [{ name: 'Minimum length', type: 'number', value: 5 }]))
      .toBe('ABCD~');
  });

  it('defaults older UTF-16LE recipes to Auto and ignores alignment for ASCII', () => {
    const input = '\xff' + le('Hello\0');
    expect(byId.get('strings')!.run(input, [{ name: 'Encoding', type: 'option', value: 'UTF-16LE' }]))
      .toBe('Hello');
    expect(run('strings', 'text\0text', { 'Byte Alignment': 'Both' })).toBe('text\ntext');
  });

  it('lets the caller choose either reading of ambiguous bytes', () => {
    const input = '\xff' + le('안녕하세요');
    const even = Buffer.from(input, 'latin1').toString('utf16le');
    expect(extract(input, 4, 'Even')).toBe(even);
    expect(extract(input, 4, 'Odd')).toBe('안녕하세요');
    expect(extract(input, 4, 'Both')).toBe('[Even @ 0] ' + even + '\n[Odd @ 1] 안녕하세요');
  });

  it('merges both streams in byte order, retaining duplicates and filtering each run', () => {
    const input = le('ABCD\0ABCD\0');
    const odd = Buffer.from(input, 'latin1').toString('utf16le', 9, 17);
    expect(extract(input, 4, 'Both')).toBe('[Even @ 0] ABCD\n[Odd @ 9] ' + odd + '\n[Even @ 10] ABCD');
    expect(extract(input, 5, 'Both')).toBe(none);
    expect(extract(le('Hello\0'), 5, 'Both')).toBe('[Even @ 0] Hello');
  });

  it.each(['Even', 'Odd'])('honors code points, invalid units and truncation in %s', (mode) => {
    const input = (mode === 'Odd' ? '\xff' : '') + le('a😀bc\ud800next\udc00last') + '\xff';
    expect(extract(input, 4, mode)).toBe('a😀bc\nnext\nlast');
    expect(extract(input, 5, mode)).toBe(none);
  });

  it.each(['中文字符', '東京大学', 'ن  一\0', '一二三一\0'])('improves Auto for %s at an odd offset', (text) => {
    expect(extract('\xff' + le(text))).toBe(text.replace('\0', ''));
  });

  it('retains the first string before a short fragment and a partial byte', () => {
    expect(extract(le('中文字符\0A') + '\0')).toBe('中文字符');
  });

  it('reads the issue example at either alignment without shifted matches', () => {
    const hello = 'H\0e\0l\0l\0o\0\0\0';
    expect(extract(hello)).toBe('Hello');
    expect(extract('\xff' + hello)).toBe('Hello');
  });

  it('preserves separate copies in byte order across alignment changes', () => {
    const mixed = 'ASCII\0\0\0' + le('Hello\0\0') + '\xff' + le('café\0Hello\0');
    expect(extract(mixed)).toBe('Hello\ncafé\nHello');
  });

  it.each(['café', '中文字符', 'नमस्ते', 'a😀bc', '😀😁😂😃'])('counts code points in %s', (text) => {
    const size = [...text].length;
    expect(extract(le(text), size)).toBe(text);
    expect(extract(le(text), size + 1)).toBe(none);
  });

  it.each(['€100', 'a€bc', 'سلام دنیا', 'C:\\用户\\test.exe'])(
    'keeps mixed-script text at both alignments: %s',
    (text) => {
      const size = [...text].length;
      for (const prefix of ['', '\xff']) {
        for (const tail of ['\0\0', le('\ud800'), le('\udc00'), le('\ud800') + '\xff', '\0', '\xff']) {
          const input = prefix + le(text) + tail;
          expect(extract(input, size)).toBe(text);
          expect(extract(input, size + 1)).toBe(none);
        }
      }
    },
  );

  it('does not read a trailing U+4E00 and the terminator as Latin-1 text', () => {
    for (const prefix of ['', '\xff']) {
      expect(extract(prefix + le('中文第一\0'))).toBe('中文第一');
      expect(extract(prefix + le('文件夹一\ud800'))).toBe('文件夹一');
    }
  });

  it.each(['', '\xff'])('keeps a mixed run before a dangling NUL byte %#', (prefix) => {
    const input = prefix + le('中文Hi') + '\0';
    expect(extract(input)).toBe('中文Hi');
    expect(extract(input, 5)).toBe(none);
  });

  it.each(['', '\xff'])('keeps a zero low byte after a padded separator %#', (prefix) => {
    const input = prefix + le('Hello\0') + '\0' + le('一二三四\0');
    expect(extract(input)).toBe('Hello\n一二三四');
    expect(extract(input, 5)).toBe('Hello');
    expect(extract(prefix + le('Hello\0\0一二三四\0'))).toBe('Hello\n一二三四');
  });

  it('retains the first code unit when a partial byte forms a shifted control', () => {
    expect(extract(le('Łódź') + '\0')).toBe('Łódź');
  });

  it('preserves adjacent strings across mixed scripts and short fragments', () => {
    const input = le('€100\0سلام دنیا\0中文字符\0A\0');
    expect(extract(input)).toBe('€100\nسلام دنیا\n中文字符');
    expect(extract('\xff' + input)).toBe('€100\nسلام دنیا\n中文字符');
  });

  it('keeps a surrogate pair intact across the output chunk boundary', () => {
    const text = 'a'.repeat(4095) + '😀b';
    expect(extract(le(text + '\0'), 4097)).toBe(text);
    expect(extract(le(text + '\0'), 4098)).toBe(none);
  });

  it('prefers a valid pair or a terminator over shifted printable units', () => {
    expect(extract('\xff' + le('हिन्दी😀'))).toBe('हिन्दी😀');
    expect(extract('\xff' + le('中文字符\0'))).toBe('中文字符');
  });

  it('keeps adjacent scripts on either side of a separator', () => {
    expect(extract(le('中文字符\0Hello\0中文字符'))).toBe('中文字符\nHello\n中文字符');
    expect(extract(le('中文字符\ud800Hello'))).toBe('中文字符\nHello');
    expect(extract('\xff' + le('AAAA\0'))).toBe('AAAA');
    expect(extract(le('快刀一把'))).toBe('快刀一把');
  });

  it.each([
    ['中文字符', '\xff'],
    ['తెలుగు', '\xff'],
    ['中文字符', '\x00'],
  ])('keeps %s before a trailing byte %#', (text, tail) => {
    expect(extract(le(text) + tail)).toBe(text);
  });

  it.each([
    ['你好世界', '\n', 'Hello'],
    ['日本語文字', '\t', 'Привет'],
    ['Ελλάδα', '\u001f', 'తెలుగు'],
  ])('keeps runs separated by controls at both offsets %#', (left, gap, right) => {
    const input = le(left + gap + right);
    const expected = left + '\n' + right;
    expect(extract(input)).toBe(expected);
    expect(extract('\xff' + input)).toBe(expected);
  });

  it('does not treat the last high byte and a partial unit as a stronger delimiter', () => {
    expect(extract(le('తెలుగు') + '\0')).toBe('తెలుగు');
    expect(extract('\xff' + le('Привет\0'))).toBe('Привет');
    expect(extract(le('中文字符\0\0中文字符'))).toBe('中文字符\n中文字符');
  });

  it.each(['一二三四', 'Hello一二三四', '一二三四\0一二三四', 'Hello\r\n中文字符'])(
    'keeps intact runs despite shifted fragments %#',
    (text) => {
      expect(extract(le(text))).toBe(text.replace(/\0|\r\n/, '\n'));
    },
  );

  it.each(['\0', '\x01'])('can switch alignment after padding %#', (pad) => {
    expect(extract(le('abcd\0') + pad + le('test\0'))).toBe('abcd\ntest');
  });

  it('does not extend a separator into the next string or a dangling byte', () => {
    expect(extract('\xff' + le('AAAA') + '\0')).toBe('AAAA');
    expect(extract('\xff' + le('中文字符\0一二三四'))).toBe('中文字符\n一二三四');
    expect(extract('\xff' + le('一二三四\0一二三四'))).toBe('一二三四\n一二三四');
  });

  it.each(['', '\xff'])('prefers a real delimiter over a shifted surrogate %#', (prefix) => {
    expect(extract(prefix + le('一二三四\0中文字符'))).toBe('一二三四\n中文字符');
    expect(extract(prefix + le('一二三四\0'))).toBe('一二三四');
  });

  it('keeps both qualifying runs when a shifted surrogate splits them unevenly', () => {
    expect(extract('\xff' + le('一二三四\ud800中文字符'))).toBe('一二三四\n中文字符');
  });

  it('breaks on non-printable supplementary code points', () => {
    expect(extract(le('left\u{f0000}right'))).toBe('left\nright');
  });

  it.each(['', '\xff', le('abc'), le('a😀b') + '\xff'])('rejects short input %#', (input) => {
    expect(extract(input)).toBe(none);
  });

  it.each(['\0\0', '\n', '\u007f', '\ud800', '\udc00'])('resumes after a break %#', (gap) => {
    expect(extract(le('left' + gap + 'right'))).toBe('left\nright');
  });

  it.each(['\xff', le('\ud800'), le('\ud800') + '\x00'])('keeps a run before truncation %#', (tail) => {
    expect(extract(le('last') + tail)).toBe('last');
  });
});

describe('the remaining settings', () => {
  it('writes NATO with the delimiter and case it is given', () => {
    expect(run('to-nato', 'ab')).toBe('Alfa Bravo');
    expect(run('to-nato', 'ab', { Delimiter: 'Comma', Case: 'Upper case' })).toBe('ALFA, BRAVO');
  });

  it('wraps quoted-printable at the width it is given', () => {
    const out = run('to-quoted-printable', 'A'.repeat(40), { 'Line length': 20 });
    expect(out.split('\r\n')[0]).toHaveLength(20);
  });

  it('encodes trailing space and tab so quoted-printable transport cannot strip them', () => {
    expect(run('to-quoted-printable', 'abc ')).toBe('abc=20');
    expect(run('to-quoted-printable', 'abc\t')).toBe('abc=09');
    expect(run('from-quoted-printable', 'abc=20')).toBe('abc ');
    expect(run('from-quoted-printable', 'abc=09')).toBe('abc\t');

    const wrapped = run('to-quoted-printable', 'a'.repeat(75) + ' ');
    expect(wrapped).toBe('a'.repeat(75) + '=\r\n=20');
    expect(run('from-quoted-printable', wrapped)).toBe('a'.repeat(75) + ' ');
  });

  it('can escape JSON without the surrounding quotes', () => {
    expect(run('json-escape', 'a"b')).toBe('"a\\"b"');
    expect(run('json-escape', 'a"b', { 'Include the quotes': false })).toBe('a\\"b');
  });

  it('can escape everything above ASCII', () => {
    expect(run('json-escape', 'café', { 'Escape non-ASCII': true })).toBe('"caf\\u00e9"');
  });

  it('round-trips surrogate pairs in ASCII-only JSON strings', () => {
    const input = 'Aé😀';
    const escaped = run('json-escape', input, { 'Escape non-ASCII': true });
    expect(escaped).toBe('"A\\u00e9\\ud83d\\ude00"');
    expect(JSON.parse(escaped)).toBe(input);
  });

  it('escapes both halves of a surrogate pair without surrounding quotes', () => {
    expect(run('json-escape', '😀', { 'Escape non-ASCII': true, 'Include the quotes': false }))
      .toBe('\\ud83d\\ude00');
  });

  it('leaves non-ASCII characters intact by default', () => {
    expect(renderText(run('json-escape', 'Aé😀'))).toBe('"Aé😀"');
  });

  it('reads UTF-16 in either byte order', () => {
    const le = String.fromCharCode(0x68, 0, 0x69, 0);
    const be = String.fromCharCode(0, 0x68, 0, 0x69);
    expect(run('from-utf16le', le)).toBe('hi');
    expect(run('from-utf16le', be, { 'Byte order': 'Big-endian' })).toBe('hi');
    expect(run('from-utf16le', be)).not.toBe('hi');
  });

  it('gives parse-uri a machine-readable form', () => {
    const parsed = JSON.parse(run('parse-uri', 'https://a.com:8443/p?x=1#f', { Output: 'JSON' }));
    expect(parsed.port).toBe('8443');
    expect(parsed.query).toEqual({ x: '1' });
  });

  it('keeps every value of a repeated query name in the parse-uri JSON', () => {
    const parsed = JSON.parse(run('parse-uri', 'https://a.com/p?id=1&id=2&x=3&id=4', { Output: 'JSON' }));
    expect(parsed.query).toEqual({ id: ['1', '2', '4'], x: '3' });
  });
});

describe('ROT brute force', () => {
  it('samples rather than printing twenty-five copies of a long message', () => {
    const long = 'a'.repeat(500);
    const out = run('rot-n', long, { 'Sample length': 10 });
    expect(out.split(LF)).toHaveLength(25);
    expect(out.split(LF)[0]).toBe(' 1: bbbbbbbbbb');
  });

  it('can drop the labels, for feeding the list onwards', () => {
    expect(run('rot-n', 'abc', { 'Print rotation amount': false }).split(LF)[0]).toBe('bcd');
  });
});
