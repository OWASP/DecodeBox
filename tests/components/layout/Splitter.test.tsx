// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Splitter } from '../../../src/components/layout/Splitter';

let container: HTMLDivElement;
let root: Root;

function renderSplitter(props: Partial<React.ComponentProps<typeof Splitter>> = {}) {
  const onChange = vi.fn<(size: number) => void>();
  act(() =>
    root.render(
      <Splitter
        value={props.value ?? 200}
        min={props.min ?? 100}
        max={props.max ?? 400}
        label={props.label ?? 'Resize pane'}
        axis={props.axis}
        onChange={onChange}
      />,
    ),
  );
  return {
    separator: container.querySelector<HTMLDivElement>('[role="separator"]')!,
    onChange,
  };
}

function key(element: HTMLElement, value: string, shiftKey = false) {
  act(() =>
    element.dispatchEvent(
      new KeyboardEvent('keydown', { key: value, shiftKey, bubbles: true, cancelable: true }),
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.documentElement.dir = '';
  vi.unstubAllGlobals();
});

describe('Splitter', () => {
  it('resizes horizontally with arrow keys, Shift, Home, and End in LTR', () => {
    const { separator, onChange } = renderSplitter({ value: 200, min: 100, max: 400 });

    key(separator, 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith(216);

    key(separator, 'ArrowLeft');
    expect(onChange).toHaveBeenLastCalledWith(184);

    key(separator, 'ArrowRight', true);
    expect(onChange).toHaveBeenLastCalledWith(264);

    key(separator, 'Home');
    expect(onChange).toHaveBeenLastCalledWith(100);

    key(separator, 'End');
    expect(onChange).toHaveBeenLastCalledWith(400);
  });

  it('reverses horizontal arrow key direction in RTL mode', () => {
    document.documentElement.dir = 'rtl';
    const { separator, onChange } = renderSplitter({ value: 200, min: 100, max: 400 });

    key(separator, 'ArrowLeft');
    expect(onChange).toHaveBeenLastCalledWith(216);

    key(separator, 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith(184);

    key(separator, 'ArrowLeft', true);
    expect(onChange).toHaveBeenLastCalledWith(264);
  });

  it('resizes vertically regardless of document dir', () => {
    document.documentElement.dir = 'rtl';
    const { separator, onChange } = renderSplitter({
      axis: 'vertical',
      value: 200,
      min: 100,
      max: 400,
    });

    expect(separator.getAttribute('aria-orientation')).toBe('horizontal');

    key(separator, 'ArrowDown');
    expect(onChange).toHaveBeenLastCalledWith(216);

    key(separator, 'ArrowUp');
    expect(onChange).toHaveBeenLastCalledWith(184);
  });

  it('clamps keyboard steps to min and max', () => {
    const { separator, onChange } = renderSplitter({ value: 105, min: 100, max: 120 });

    key(separator, 'ArrowLeft');
    expect(onChange).toHaveBeenLastCalledWith(100);

    key(separator, 'ArrowRight', true);
    expect(onChange).toHaveBeenLastCalledWith(120);
  });

  it('cleans up window listeners on pointercancel', () => {
    const { separator, onChange } = renderSplitter({ value: 200, min: 100, max: 400 });

    act(() => {
      separator.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, pointerId: 1, bubbles: true }));
    });
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 130, pointerId: 1 }));
    });
    expect(onChange).toHaveBeenLastCalledWith(230);

    act(() => {
      window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
    });

    onChange.mockClear();
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 180, pointerId: 1 }));
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ignores unrelated pointers during an active drag', () => {
    const { separator, onChange } = renderSplitter({ value: 200, min: 100, max: 400 });

    act(() => {
      separator.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, pointerId: 1, bubbles: true }));
    });
    act(() => {
      separator.dispatchEvent(new PointerEvent('pointerdown', { clientX: 300, pointerId: 2, bubbles: true }));
    });
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 350, pointerId: 2 }));
    });
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 2 }));
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2 }));
    });

    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 140, pointerId: 1 }));
    });
    expect(onChange).toHaveBeenLastCalledWith(240);

    act(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
    });
    onChange.mockClear();
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 180, pointerId: 1 }));
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});
