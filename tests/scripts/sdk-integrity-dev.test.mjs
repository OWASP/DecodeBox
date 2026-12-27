import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readRegularFile } from '../../scripts/sdk-integrity.mjs';

// Emulate the Windows metadata discrepancy even on Node versions with the libuv fix.
const state = vi.hoisted(() => ({ opens: 0, closed: [], reads: [] }));
const TARGET = 'dev-zero-target.txt';
const windows = process.platform === 'win32';

vi.mock('node:fs/promises', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    async lstat(path, options) {
      const stats = await actual.lstat(path, options);
      if (basename(String(path)) === TARGET) stats.dev = state.pathDevice;
      return stats;
    },
    async open(path, ...args) {
      if (basename(String(path)) !== TARGET) return actual.open(path, ...args);
      const call = ++state.opens;
      const handle = await actual.open(call === state.otherFileOn ? state.other : path, ...args);
      const stat = handle.stat.bind(handle);
      handle.stat = async options => {
        if (call === state.statFailureOn) throw new Error('Cannot stat verification handle');
        const stats = await stat(options);
        stats.dev = call === state.wrongVolumeOn ? 2n : state.handleDevice;
        return stats;
      };
      const readFile = handle.readFile.bind(handle);
      handle.readFile = (...args) => {
        state.reads.push(call);
        return readFile(...args);
      };
      const close = handle.close.bind(handle);
      handle.close = async () => {
        await close();
        state.closed.push(call);
      };
      return handle;
    },
  };
});

describe('SDK filesystem integrity with mismatched device IDs', () => {
  let dir;
  let target;

  beforeEach(async () => {
    dir = await mkdtemp(join(await realpath(tmpdir()), 'decodebox-dev-zero-'));
    target = join(dir, TARGET);
    Object.assign(state, {
      opens: 0, closed: [], reads: [], pathDevice: 0n, handleDevice: 1n,
      other: join(dir, 'other.txt'), otherFileOn: 0, wrongVolumeOn: 0, statFailureOn: 0,
    });
    await writeFile(target, 'original');
    await writeFile(state.other, 'another!');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('rejects path metadata for a different file before opening a verification handle', async () => {
    state.otherFileOn = 1;
    await expect(readRegularFile(target)).rejects.toThrow(/replaced file/i);
    expect(state.opens).toBe(1);
  });

  it('rejects a nonzero device mismatch without a verification handle', async () => {
    state.pathDevice = 2n;
    await expect(readRegularFile(target)).rejects.toThrow(/^Replaced file:/);
    expect(state.opens).toBe(1);
  });

  it.skipIf(windows)('rejects a zero device mismatch outside Windows', async () => {
    await expect(readRegularFile(target)).rejects.toThrow(/^Replaced file:/);
    expect(state.opens).toBe(1);
  });

  describe.runIf(windows)('Windows fallback', () => {
    it('verifies the path twice and reads only from the original handle', async () => {
      await expect(readRegularFile(target)).resolves.toEqual(Buffer.from('original'));
      expect(state.opens).toBe(3);
      expect(state.reads).toEqual([1]);
      expect(state.closed).toEqual([2, 3, 1]);
    });

    it.each([
      ['file before reading', 'otherFileOn', 2, /^Replaced file:/],
      ['device before reading', 'wrongVolumeOn', 2, /^Replaced file:/],
      ['file after reading', 'otherFileOn', 3, /^Replaced file during read:/],
      ['device after reading', 'wrongVolumeOn', 3, /^Replaced file during read:/],
    ])('rejects a different %s', async (_scenario, statChange, call, message) => {
      state[statChange] = call;
      await expect(readRegularFile(target)).rejects.toThrow(message);
      expect(state.opens).toBe(call);
    });

    it('rejects a missing device ID on the original handle', async () => {
      state.handleDevice = 0n;
      await expect(readRegularFile(target)).rejects.toThrow(/^Replaced file:/);
      expect(state.opens).toBe(1);
    });

    it('closes both handles when verification fails', async () => {
      state.statFailureOn = 2;
      await expect(readRegularFile(target)).rejects.toThrow(/cannot stat verification handle/i);
      expect(state.closed).toEqual([2, 1]);
      expect(state.reads).toEqual([]);
    });
  });
});
