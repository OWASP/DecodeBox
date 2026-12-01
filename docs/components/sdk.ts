import { withBase } from '@rspress/core/runtime';
import type DecodeBox from '../../dist/sdk/decodebox.mjs';

export type BrowserSdk = typeof DecodeBox;
export type Operation = ReturnType<BrowserSdk['listOperations']>[number];
export type OperationArg = Operation['args'][number];

let ready: Promise<BrowserSdk> | undefined;

export function loadSdk(): Promise<BrowserSdk> {
  if (ready) return ready;
  const script = document.createElement('script');
  script.src = process.env.NODE_ENV === 'development' ? withBase('/sdk-local.js') : '/api.js';

  ready = new Promise<BrowserSdk>((resolve, reject) => {
    script.onload = () => {
      const sdk = (globalThis as typeof globalThis & { DecodeBox?: BrowserSdk }).DecodeBox;
      if (!sdk) {
        reject(new Error('The DecodeBox SDK did not initialize.'));
        return;
      }
      sdk.ready.then(() => resolve(sdk), reject);
    };
    script.onerror = () => reject(new Error('Could not load the DecodeBox SDK. Try again.'));
    document.head.append(script);
  }).catch((error: unknown) => {
    script.remove();
    ready = undefined;
    throw error;
  });
  return ready;
}
