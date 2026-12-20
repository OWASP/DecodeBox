// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Splitter } from './Splitter';

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.documentElement.dir = '';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.documentElement.dir = '';
  vi.unstubAllGlobals();
});

describe('Splitter', () => {
  it('resizes horizontally with ArrowLeft/ArrowRight in LTR mode', async () => {
    const onChange = vi.fn();
    await act(() =>
      root.render(<Splitter value={300} min={100} max={600} label="Resize pane" onChange={onChange} />),
    );
    const sep = container.querySelector('[role="separator"]') as HTMLElement;

    await act(() => {
      sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    });

    expect(onChange).toHaveBeenNthCalledWith(1, 284);
    expect(onChange).toHaveBeenNthCalledWith(2, 316);
    expect(onChange).toHaveBeenNthCalledWith(3, 364);
  });

  it('reverses ArrowLeft/ArrowRight direction in RTL mode to match pointer dragging', async () => {
    document.documentElement.dir = 'rtl';
    const onChange = vi.fn();
    await act(() =>
      root.render(<Splitter value={300} min={100} max={600} label="Resize pane" onChange={onChange} />),
    );
    const sep = container.querySelector('[role="separator"]') as HTMLElement;

    await act(() => {
      sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });

    expect(onChange).toHaveBeenNthCalledWith(1, 316);
    expect(onChange).toHaveBeenNthCalledWith(2, 284);
  });

  it('cleans up drag state and window listeners on pointercancel', async () => {
    const onChange = vi.fn();
    await act(() =>
      root.render(<Splitter value={300} min={100} max={600} label="Resize pane" onChange={onChange} />),
    );
    const sep = container.querySelector('[role="separator"]') as HTMLElement;
    sep.setPointerCapture = vi.fn();

    await act(() => {
      sep.dispatchEvent(new PointerEvent('pointerdown', { clientX: 200, pointerId: 1, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 240 }));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(340);

    await act(() => {
      window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 280 }));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
