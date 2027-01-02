import type { WorkerMessage, WorkerReadyMessage, WorkerRequest } from './engine.worker';


type Unposted<T> = T extends unknown ? Omit<T, 'id'> : never;
export type WorkerCall = Unposted<WorkerRequest>;

export const WORKER_THRESHOLD = 64 * 1024;

interface PendingEntry {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

interface QueuedEntry extends PendingEntry {
  id: number;
  request: WorkerCall;
  local: () => Promise<unknown>;
}

let worker: Worker | null = null;
let workerReady = false;
let unavailable = false;
let nextId = 1;

const pending = new Map<number, PendingEntry>();
const queued: QueuedEntry[] = [];

function isReadyMessage(message: WorkerMessage): message is WorkerReadyMessage {
  return 'kind' in message && message.kind === 'ready';
}

function dispatchRequest(
  instance: Worker,
  id: number,
  request: WorkerCall,
  entry: PendingEntry,
): void {
  pending.set(id, entry);
  try {
    instance.postMessage({ ...request, id } as WorkerRequest);
  } catch (error) {
    pending.delete(id);
    entry.reject(error instanceof Error ? error : new Error('Failed to post message to worker.'));
  }
}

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
    workerReady = false;

    instance.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
      if (worker !== instance) return;
      const message = event.data;
      if (isReadyMessage(message)) {
        workerReady = true;
        const toDispatch = queued.splice(0);
        for (const item of toDispatch) {
          if (worker !== instance) {
            item.local().then(item.resolve, (error: unknown) => {
              item.reject(error instanceof Error ? error : new Error('The engine failed.'));
            });
            continue;
          }
          dispatchRequest(instance, item.id, item.request, {
            resolve: item.resolve,
            reject: item.reject,
          });
        }
        return;
      }

      const waiting = pending.get(message.id);
      if (!waiting) return;
      pending.delete(message.id);
      if (message.ok) waiting.resolve(message.result);
      else waiting.reject(new Error(message.error));
    });

    instance.addEventListener('error', () => {
      if (worker !== instance) return;
      const wasReady = workerReady;
      worker = null;
      workerReady = false;
      try {
        instance.terminate();
      } catch {
        // Ignore termination failures on an already stopped worker.
      }

      if (!wasReady) {
        // Worker script failed to load before becoming ready: disable worker and run queued work locally.
        unavailable = true;
        const notDispatched = queued.splice(0);
        for (const item of notDispatched) {
          item.local().then(item.resolve, (error: unknown) => {
            item.reject(error instanceof Error ? error : new Error('The engine failed.'));
          });
        }
        return;
      }

      const failures = [...pending.values()];
      pending.clear();
      for (const waiting of failures) waiting.reject(new Error('The engine worker stopped.'));
    });

    return instance;
  } catch {
    unavailable = true;
    worker = null;
    workerReady = false;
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
    const entry: PendingEntry = {
      resolve: (value) => resolve(value as T),
      reject,
    };
    if (workerReady) {
      dispatchRequest(instance, id, request, entry);
    } else {
      queued.push({
        id,
        request,
        local: () => local(),
        ...entry,
      });
    }
  });
}

export function workerActive(): boolean {
  return worker !== null && !unavailable;
}
