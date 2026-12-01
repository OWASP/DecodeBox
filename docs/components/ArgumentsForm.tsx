import { useId } from 'react';
import type { OperationArg } from './sdk';

interface Props {
  argument: OperationArg;
  onChange: (next: OperationArg) => void;
}

export function ArgumentField({ argument, onChange }: Props) {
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
      {type === 'option' && <select {...common} value={String(value)}
        onChange={(event) => updateValue(event.currentTarget.value)}>
        {argument.options?.map((option) => <option key={option} value={option}>
          {argument.optionLabels?.[option] ?? option}
        </option>)}
      </select>}
      {type === 'number' && <input {...common} type="number" required step="any"
        min={argument.min} max={argument.max} defaultValue={String(value)}
        onChange={(event) => updateValue(event.currentTarget.valueAsNumber)} />}
      {type === 'textarea' && <textarea {...common} value={String(value)} rows={3}
        onChange={(event) => updateValue(event.currentTarget.value)} />}
      {(type === 'string' || type === 'toggleString') && <input {...common}
        type="text" value={String(value)} onChange={(event) => updateValue(event.currentTarget.value)} />}
      {type === 'toggleString' && argument.toggleValues && (
        <div>
          <label htmlFor={id + '-format'}>{name} format</label>
          <select id={id + '-format'} value={argument.toggleValue ?? ''} onChange={(event) => onChange({
            ...argument, toggleValue: event.currentTarget.value,
          })}>
            {argument.toggleValues.map((format) => <option key={format}>{format}</option>)}
          </select>
        </div>
      )}
      <small id={hintId}>{hint}</small>
    </div>
  );
}
