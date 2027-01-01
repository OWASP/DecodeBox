import type { WorkerRequest, WorkerResponse } from './engine.worker';


type Unposted<T> = T extends unknown ? Omit<T, 'id'> : never;
export type WorkerCall = Unposted<WorkerRequest>;

export const WORKER_THRESHOLD = 64 * 1024;

let worker: Worker | null = null;
let unavailable = false;
let nextId = 1;

const pending = new Map<number, { resolve: (value: unknown) => void; reject: (reason: Error) => void }>();

function ensureWorker(): Worker | null {
  if (unavailable) return null;
  if (worker) return worker;

  if (typeof location !== 'undefined' && location.protocol === 'file:') {
    unavailable = true;
    return null;
  }

  if (typeof Worker === 'undefined') {
    unavailable = true;
    return null;
  }

  try {
    const instance = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    worker = instance;

    instance.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      if (worker !== instance) return;
      const response = event.data;
      const waiting = pending.get(response.id);
      if (!waiting) return;
      pending.delete(response.id);
      if (response.ok) waiting.resolve(response.result);
      else waiting.reject(new Error(response.error));
    });

    instance.addEventListener('error', () => {
      if (worker !== instance) return;
      worker = null;
      try {
        instance.terminate();
      } catch {
        // Ignore termination failures on an already stopped worker.
      }
      const failures = [...pending.values()];
      pending.clear();
      for (const waiting of failures) waiting.reject(new Error('The engine worker stopped.'));
    });

    return instance;
  } catch {
    unavailable = true;
    worker = null;
    return null;
  }
}

export async function offload<T>(
  input: string,
  request: WorkerCall,
  local: () => Promise<T>,
): Promise<T> {
  if (input.length < WORKER_THRESHOLD) return local();

  const instance = ensureWorker();
  if (!instance) return local();

  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: (value) => resolve(value as T),
      reject,
    });
    try {
      instance.postMessage({ ...request, id } as WorkerRequest);
    } catch (error) {
      pending.delete(id);
      reject(error instanceof Error ? error : new Error('Failed to post message to worker.'));
    }
  });
}

export function workerActive(): boolean {
  return worker !== null && !unavailable;
}
