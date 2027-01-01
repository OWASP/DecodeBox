import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkerRequest, WorkerResponse } from '../../src/engine/worker/engine.worker';

type Listener = (event: unknown) => void;

class MockWorker {
  static instances: MockWorker[] = [];
  posted: WorkerRequest[] = [];
  terminated = false;
  postError: Error | null = null;
  private listeners = new Map<string, Listener[]>();

  constructor() {
    MockWorker.instances.push(this);
  }

  addEventListener(type: string, listener: Listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  postMessage(message: WorkerRequest) {
    if (this.postError) throw this.postError;
    this.posted.push(message);
  }

  terminate() {
    this.terminated = true;
  }

  emitMessage(data: WorkerResponse) {
    for (const listener of this.listeners.get('message') ?? []) {
      listener({ data });
    }
  }

  emitError() {
    for (const listener of this.listeners.get('error') ?? []) {
      listener(new Event('error'));
    }
  }
}

async function loadClient() {
  vi.resetModules();
  return import('../../src/engine/worker/client');
}

afterEach(() => {
  MockWorker.instances = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('worker client offload()', () => {
  it('falls back to local() when Worker is unavailable or throws on creation', async () => {
    vi.stubGlobal('Worker', undefined);
    let client = await loadClient();
    const large = 'a'.repeat(client.WORKER_THRESHOLD);

    const localMissing = vi.fn().mockResolvedValue('local-missing');
    await expect(client.offload(large, { kind: 'detect', input: large }, localMissing)).resolves.toBe(
      'local-missing',
    );
    expect(localMissing).toHaveBeenCalledTimes(1);
    expect(client.workerActive()).toBe(false);

    vi.stubGlobal(
      'Worker',
      class ThrowingWorker {
        constructor() {
          throw new Error('CSP blocked');
        }
      },
    );
    client = await loadClient();
    const localThrow = vi.fn().mockResolvedValue('local-throw');
    await expect(client.offload(large, { kind: 'detect', input: large }, localThrow)).resolves.toBe(
      'local-throw',
    );
    expect(localThrow).toHaveBeenCalledTimes(1);
    expect(client.workerActive()).toBe(false);
  });

  it('rejects without calling local() when a dispatched job returns an execution error', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const client = await loadClient();
    const large = 'a'.repeat(client.WORKER_THRESHOLD);
    const local = vi.fn().mockResolvedValue('should-not-run');

    const promise = client.offload(large, { kind: 'detect', input: large }, local);
    const instance = MockWorker.instances[0]!;
    expect(instance.posted).toHaveLength(1);

    instance.emitMessage({ id: instance.posted[0]!.id, ok: false, error: 'Step failed in worker' });

    await expect(promise).rejects.toThrow('Step failed in worker');
    expect(local).not.toHaveBeenCalled();
    expect(client.workerActive()).toBe(true);
  });

  it('rejects all pending requests on worker crash without replaying locally and respawns on next call', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const client = await loadClient();
    const large = 'a'.repeat(client.WORKER_THRESHOLD);
    const local = vi.fn().mockResolvedValue('should-not-run');

    const first = client.offload(large, { kind: 'detect', input: large }, local);
    const second = client.offload(large, { kind: 'analyse', input: large }, local);
    const crashed = MockWorker.instances[0]!;
    expect(crashed.posted).toHaveLength(2);

    crashed.emitError();

    await expect(first).rejects.toThrow('The engine worker stopped.');
    await expect(second).rejects.toThrow('The engine worker stopped.');
    expect(local).not.toHaveBeenCalled();
    expect(crashed.terminated).toBe(true);
    expect(client.workerActive()).toBe(false);

    // A later call must spawn a fresh worker rather than falling back locally.
    const third = client.offload(large, { kind: 'detect', input: large }, local);
    expect(MockWorker.instances).toHaveLength(2);
    const fresh = MockWorker.instances[1]!;
    expect(client.workerActive()).toBe(true);

    fresh.emitMessage({ id: fresh.posted[0]!.id, ok: true, result: ['ok'] });
    await expect(third).resolves.toEqual(['ok']);
    expect(local).not.toHaveBeenCalled();
  });

  it('ignores error and message events from a retired worker after a new worker is spawned', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const client = await loadClient();
    const large = 'a'.repeat(client.WORKER_THRESHOLD);
    const local = vi.fn().mockResolvedValue('should-not-run');

    const first = client.offload(large, { kind: 'detect', input: large }, local);
    const retired = MockWorker.instances[0]!;
    retired.emitError();
    await expect(first).rejects.toThrow('The engine worker stopped.');

    const second = client.offload(large, { kind: 'detect', input: large }, local);
    const active = MockWorker.instances[1]!;
    expect(active.posted).toHaveLength(1);

    // Late error and message events from the retired worker must not touch B's pending request.
    retired.emitError();
    retired.emitMessage({ id: active.posted[0]!.id, ok: false, error: 'stale worker error' });

    active.emitMessage({ id: active.posted[0]!.id, ok: true, result: ['from-b'] });
    await expect(second).resolves.toEqual(['from-b']);
    expect(local).not.toHaveBeenCalled();
  });

  it('rejects without calling local() if postMessage throws', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const client = await loadClient();
    const large = 'a'.repeat(client.WORKER_THRESHOLD);
    const local = vi.fn().mockResolvedValue('should-not-run');

    // Initialize worker cleanly first, then simulate postMessage failure.
    const warm = client.offload(large, { kind: 'detect', input: large }, local);
    const instance = MockWorker.instances[0]!;
    instance.emitMessage({ id: instance.posted[0]!.id, ok: true, result: [] });
    await warm;

    instance.postError = new Error('DataCloneError');
    await expect(client.offload(large, { kind: 'detect', input: large }, local)).rejects.toThrow(
      'DataCloneError',
    );
    expect(local).not.toHaveBeenCalled();
  });
});
