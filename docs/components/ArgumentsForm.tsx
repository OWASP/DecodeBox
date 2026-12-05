import { useId } from 'react';
import type { OperationArg } from './sdk';

interface Props {
  argument: OperationArg;
  defaultValue: OperationArg['value'];
  fixed: boolean;
  onChange: (next: OperationArg) => void;
}

export function ArgumentField({ argument, defaultValue, fixed, onChange }: Props) {
  const id = useId();
  const hintId = id + '-hint';
  const { name, value, type, hint } = argument;
  const common = { id, 'aria-describedby': hintId };
  const updateValue = (next: OperationArg['value']) => onChange({ ...argument, value: next });

  return (
    <div className="sdk-field">
      <label htmlFor={id}>{name}</label>
      {type === 'boolean' && <input {...common} type="checkbox" checked={Boolean(value)}
        onChange={(event) => updateValue(event.currentTarget.checked)} />}
      {type === 'option' && <select {...common} value={String(value)} disabled={fixed}
        onChange={(event) => updateValue(event.currentTarget.value)}>
        {argument.options?.map((option) => <option key={option} value={option}>
          {argument.optionLabels?.[option] ?? option}
        </option>)}
      </select>}
      {type === 'number' && <input {...common} type="number" required step="any"
        min={argument.min} max={argument.max} value={value === '' ? '' : Number(value)}
        onChange={(event) => {
          const number = event.currentTarget.valueAsNumber;
          updateValue(Number.isFinite(number) ? number : '');
        }} />}
      {type === 'textarea' && <textarea {...common} value={String(value)} rows={3}
        onChange={(event) => updateValue(event.currentTarget.value)} />}
      {(type === 'string' || type === 'toggleString') && <input {...common}
        type="text" value={String(value)} onChange={(event) => updateValue(event.currentTarget.value)} />}
      {type === 'toggleString' && argument.toggleValues && (
        <div>
          <label htmlFor={id + '-format'}>{name} format</label>
          <select id={id + '-format'} aria-describedby={hintId} value={argument.toggleValue ?? ''} onChange={(event) => onChange({
            ...argument, toggleValue: event.currentTarget.value,
          })}>
            {argument.toggleValues.map((format) => <option key={format}>{format}</option>)}
          </select>
        </div>
      )}
      <small id={hintId}>
        {hint && <>{hint}<br /></>}
        {fixed ? 'Set by the lab mode.' : <>Default <code>{JSON.stringify(defaultValue)}</code></>}
      </small>
    </div>
  );
}
