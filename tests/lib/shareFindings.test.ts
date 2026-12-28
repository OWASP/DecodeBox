import { afterEach, describe, expect, it, vi } from 'vitest';
import { listOperations, type OperationDef, type RecipeStep } from '../../src/engine';
import { decodeShare, encodeShare, reviewShare } from '../../src/lib/share';
import { findUnmarkedSecrets } from '../../src/lib/shareFindings';

// Built at runtime so secret scanners and push protection do not see key-shaped literals.
const AWS_KEY = 'AKIA' + 'IOSFODNN7EXAMPLE';
const GITHUB_TOKEN = 'ghp_' + 'a'.repeat(36);
const PRIVATE_KEY = '-----BEGIN ' + 'RSA PRIVATE KEY-----';
const PASSWORD = 'hunter' + '2';
const CONNECTION = `postgres://app:${PASSWORD}@db.internal/prod`;

let cached: OperationDef[] | null = null;
async function ops(): Promise<OperationDef[]> {
  cached ??= await listOperations();
  return cached;
}

async function steps(...opIds: string[]): Promise<RecipeStep[]> {
  const all = await ops();
  return opIds.map((opId, i) => {
    const definition = all.find((o) => o.id === opId);
    if (!definition) throw new Error(`Unknown operation '${opId}'`);
    return { uid: `s${i}`, opId, args: definition.args.map((a) => ({ ...a })), disabled: false };
  });
}

function setArg(step: RecipeStep, name: string, value: string): void {
  step.args.find((arg) => arg.name === name)!.value = value;
}

afterEach(() => vi.restoreAllMocks());

describe('findUnmarkedSecrets', () => {
  it.each([
    ['a cloud key', AWS_KEY],
    ['a GitHub token', GITHUB_TOKEN],
    ['a private key header', PRIVATE_KEY],
    ['a connection string with a password', CONNECTION],
    ['a key inside a sentence', `upload with ${AWS_KEY} today`],
  ])('flags %s in a replacement value', async (_label, secret) => {
    const [step] = await steps('find-replace');
    setArg(step!, 'Find', 'token');
    setArg(step!, 'Replace', secret);
    expect(findUnmarkedSecrets([step!])).toEqual([{ stepId: 's0', argumentId: 'Replace' }]);
  });

  it('reports every flagged argument across steps, in order', async () => {
    const recipe = await steps('find-replace', 'find-replace', 'find-replace');
    setArg(recipe[0]!, 'Find', AWS_KEY);
    setArg(recipe[1]!, 'Find', 'plain');
    setArg(recipe[2]!, 'Replace', GITHUB_TOKEN);
    expect(findUnmarkedSecrets(recipe)).toEqual([
      { stepId: 's0', argumentId: 'Find' },
      { stepId: 's2', argumentId: 'Replace' },
    ]);
  });

  it('includes disabled steps because they are serialised into the link', async () => {
    const [step] = await steps('find-replace');
    step!.disabled = true;
    setArg(step!, 'Replace', AWS_KEY);
    expect(findUnmarkedSecrets([step!])).toEqual([{ stepId: 's0', argumentId: 'Replace' }]);
  });

  it.each([
    'hello world',
    'https://example.com/path?q=1',
    'http://example.com:8080/path',
    'https://user@example.com/',
    'user@example.com',
    "' OR 1=1 --",
    '../../etc/passwd',
    'AKIA-not-a-key',
    'sk-short',
    'postgres://localhost:5432/db',
  ])('does not flag %s', async (value) => {
    const [step] = await steps('find-replace');
    setArg(step!, 'Find', value);
    expect(findUnmarkedSecrets([step!])).toEqual([]);
  });

  it('finds nothing in a recipe left at its defaults, or in no recipe', async () => {
    expect(findUnmarkedSecrets(await steps('find-replace'))).toEqual([]);
    expect(findUnmarkedSecrets([])).toEqual([]);
  });

  it('never returns or logs the matched value', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const recipe = await steps('find-replace', 'find-replace');
    setArg(recipe[0]!, 'Replace', AWS_KEY);
    setArg(recipe[1]!, 'Replace', CONNECTION);
    const serialised = JSON.stringify(findUnmarkedSecrets(recipe));
    expect(serialised.includes(AWS_KEY)).toBe(false);
    expect(serialised.includes(PASSWORD)).toBe(false);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('does not mutate the steps it checks', async () => {
    const recipe = await steps('find-replace');
    setArg(recipe[0]!, 'Replace', AWS_KEY);
    const before = structuredClone(recipe);
    findUnmarkedSecrets(recipe);
    expect(recipe).toEqual(before);
  });

  it('recognises a key spanning the former scan limit without inventing a word boundary', async () => {
    const recipe = await steps('find-replace');
    const limit = 16 * 1024;
    setArg(recipe[0]!, 'Find', ' '.repeat(limit - AWS_KEY.length) + AWS_KEY + 'x');
    setArg(recipe[0]!, 'Replace', ' '.repeat(limit - 4) + AWS_KEY);
    expect(findUnmarkedSecrets(recipe)).toEqual([{ stepId: 's0', argumentId: 'Replace' }]);
  });

  it('stays fast on repeated schemes and still checks later connection strings', async () => {
    const [step] = await steps('find-replace');
    setArg(step!, 'Find', 'redis://a:'.repeat(13_000));
    // The slash in the password excludes the basic-auth URL rule.
    setArg(step!, 'Replace', 'redis://a:'.repeat(13_000) + ' postgres://app:a/b@db.test');
    const started = performance.now();
    expect(findUnmarkedSecrets([step!])).toEqual([{ stepId: 's0', argumentId: 'Replace' }]);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('findUnmarkedSecrets with share links', () => {
  it('puts a flagged unmarked argument up for review', async () => {
    const all = await ops();
    const recipe = await steps('find-replace');
    setArg(recipe[0]!, 'Replace', AWS_KEY);
    expect(reviewShare(recipe, all, findUnmarkedSecrets(recipe))).toEqual(
      new Map([['s0', new Set(['Replace'])]]),
    );
  });

  it('warns once when the metadata and the pattern check flag the same argument', async () => {
    const all = await ops();
    const recipe = await steps('aes-decrypt');
    const key = recipe[0]!.args.find((arg) => arg.sensitive && typeof arg.value === 'string');
    expect(key).toBeDefined();
    key!.value = AWS_KEY;
    const findings = findUnmarkedSecrets(recipe);
    expect(findings).toContainEqual({ stepId: 's0', argumentId: key!.name });
    const review = reviewShare(recipe, all, findings);
    const flagged = [...(review.get('s0') ?? [])].filter((name) => name === key!.name);
    expect(flagged).toEqual([key!.name]);
  });

  it('leaves a recipe with no matches unchanged', async () => {
    const all = await ops();
    const recipe = await steps('find-replace');
    setArg(recipe[0]!, 'Find', 'a');
    setArg(recipe[0]!, 'Replace', 'b');
    expect(reviewShare(recipe, all, findUnmarkedSecrets(recipe)).size).toBe(0);
  });

  it('shares a sanitized copy that restores other settings and keeps the original recipe', async () => {
    const all = await ops();
    const recipe = await steps('find-replace', 'find-replace');
    setArg(recipe[0]!, 'Find', 'hello');
    setArg(recipe[0]!, 'Replace', AWS_KEY);
    setArg(recipe[0]!, 'Type', 'Simple string');
    setArg(recipe[1]!, 'Find', 'a');
    setArg(recipe[1]!, 'Replace', 'b');
    const original = structuredClone(recipe);

    const review = reviewShare(recipe, all, findUnmarkedSecrets(recipe));
    expect(review).toEqual(new Map([['s0', new Set(['Replace'])]]));

    const link = await encodeShare(recipe, all, undefined, review);
    expect(recipe).toEqual(original);

    const restored = await decodeShare(link, all);
    const first = restored!.steps[0]!;
    const second = restored!.steps[1]!;
    expect(first.args.find((a) => a.name === 'Replace')).toMatchObject({
      value: '',
      hint: 'Removed from shared copy',
    });
    expect(first.args.find((a) => a.name === 'Find')?.value).toBe('hello');
    expect(first.args.find((a) => a.name === 'Type')?.value).toBe('Simple string');
    expect(second.args.find((a) => a.name === 'Find')?.value).toBe('a');
    expect(second.args.find((a) => a.name === 'Replace')?.value).toBe('b');
    expect(restored!.steps.map((s) => s.opId)).toEqual(['find-replace', 'find-replace']);
    expect(JSON.stringify(restored).includes(AWS_KEY)).toBe(false);
  });
});
