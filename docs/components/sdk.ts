import { withBase } from '@rspress/core/runtime';
import type DecodeBox from '../../dist/sdk/decodebox.mjs';

export type BrowserSdk = typeof DecodeBox;
export type Operation = ReturnType<BrowserSdk['listOperations']>[number];
export type OperationArg = Operation['args'][number];

// Avoid serializing a second copy of large inputs on every keystroke.
export function exampleInput(input: string) {
  return input.length > 4096
    ? 'document.querySelector("textarea[name=input]").value'
    : JSON.stringify(input).replaceAll('<', '\\u003c');
}

let ready: Promise<BrowserSdk> | undefined;

export function loadSdk(): Promise<BrowserSdk> {
  if (ready) return ready;
  const script = document.createElement('script');
  script.src = process.env.NODE_ENV === 'development' ? withBase('/sdk-local.js') : '/api.js';

  ready = new Promise<void>((resolve, reject) => {
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load the DecodeBox SDK. Try again.'));
    document.head.append(script);
  }).then(async () => {
    const sdk = (globalThis as typeof globalThis & { DecodeBox?: BrowserSdk }).DecodeBox;
    if (typeof sdk?.ready?.then !== 'function' || typeof sdk.executeOperation !== 'function' ||
        typeof sdk.detect !== 'function' || typeof sdk.capabilities !== 'function') {
      throw new Error('The DecodeBox SDK did not initialize. Try again.');
    }
    await sdk.ready;
    return sdk;
  }).catch((error: unknown) => {
    script.remove();
    ready = undefined;
    throw error;
  });
  return ready;
}
