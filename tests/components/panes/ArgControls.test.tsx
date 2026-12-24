// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OperationArg } from '../../../src/engine';
import { ArgControl } from '../../../src/components/panes/ArgControls';

let container: HTMLDivElement;
let root: Root;

function setInputValue(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
  descriptor.set!.call(input, value);
  act(() => {
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function renderNumberArg(initial: Partial<OperationArg> = {}) {
  const onChangeSpy = vi.fn<(patch: Partial<OperationArg>) => void>();

  function Harness() {
    const [arg, setArg] = useState<OperationArg>({
      name: 'Radix',
      type: 'number',
      value: 16,
      min: 2,
      max: 36,
      ...initial,
    });

    return (
      <ArgControl
        stepUid="step-1"
        arg={arg}
        onChange={(patch) => {
          onChangeSpy(patch);
          setArg((prev) => ({ ...prev, ...patch }));
        }}
      />
    );
  }

  act(() => {
    root.render(<Harness />);
  });

  return {
    input: () => container.querySelector<HTMLInputElement>('input[type="number"]')!,
    onChangeSpy,
  };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('ArgControl number input', () => {
  it('allows clearing the input without snapping to 0 and commits the retyped number', () => {
    const { input, onChangeSpy } = renderNumberArg({ value: 16 });

    act(() => {
      input().focus();
    });
    setInputValue(input(), '');

    expect(input().value).toBe('');
    expect(onChangeSpy).not.toHaveBeenCalled();

    setInputValue(input(), '8');
    expect(input().value).toBe('8');
    expect(onChangeSpy).toHaveBeenCalledTimes(1);
    expect(onChangeSpy).toHaveBeenCalledWith({ value: 8 });
  });

  it('restores the last valid value on blur when left empty', () => {
    const { input, onChangeSpy } = renderNumberArg({ value: 13 });

    act(() => {
      input().focus();
    });
    setInputValue(input(), '');
    expect(input().value).toBe('');

    act(() => {
      input().blur();
    });

    expect(input().value).toBe('13');
    expect(onChangeSpy).not.toHaveBeenCalled();
  });

  it('supports negative numbers and explicitly entered zero without emitting NaN', () => {
    const { input, onChangeSpy } = renderNumberArg({ value: 5, min: -25, max: 25 });

    act(() => {
      input().focus();
    });
    setInputValue(input(), '-5');
    expect(onChangeSpy).toHaveBeenLastCalledWith({ value: -5 });

    setInputValue(input(), '0');
    expect(input().value).toBe('0');
    expect(onChangeSpy).toHaveBeenLastCalledWith({ value: 0 });
  });

  it('syncs external arg.value updates when not editing', () => {
    const onChangeSpy = vi.fn<(patch: Partial<OperationArg>) => void>();
    const makeArg = (value: number): OperationArg => ({
      name: 'Amount',
      type: 'number',
      value,
    });

    act(() => {
      root.render(<ArgControl stepUid="step-1" arg={makeArg(13)} onChange={onChangeSpy} />);
    });
    expect(container.querySelector<HTMLInputElement>('input[type="number"]')!.value).toBe('13');

    act(() => {
      root.render(<ArgControl stepUid="step-1" arg={makeArg(7)} onChange={onChangeSpy} />);
    });
    expect(container.querySelector<HTMLInputElement>('input[type="number"]')!.value).toBe('7');
  });

  it('does not overwrite an external value update on blur when focused without editing', () => {
    const onChangeSpy = vi.fn<(patch: Partial<OperationArg>) => void>();
    const makeArg = (value: number): OperationArg => ({
      name: 'Radix',
      type: 'number',
      value,
    });

    act(() => {
      root.render(<ArgControl stepUid="step-1" arg={makeArg(16)} onChange={onChangeSpy} />);
    });

    const input = container.querySelector<HTMLInputElement>('input[type="number"]')!;
    act(() => {
      input.focus();
    });

    act(() => {
      root.render(<ArgControl stepUid="step-1" arg={makeArg(8)} onChange={onChangeSpy} />);
    });
    expect(input.value).toBe('8');

    act(() => {
      input.blur();
    });

    expect(input.value).toBe('8');
    expect(onChangeSpy).not.toHaveBeenCalled();
  });
});
