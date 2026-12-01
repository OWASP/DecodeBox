import { useId, useState } from 'react';
import { withBase } from '@rspress/core/runtime';
import catalogue from '../generated/operations.json';
import { OperationRunner } from './OperationRunner';
import type { Operation } from './sdk';

const operations = catalogue as Operation[];
const searchIndex = operations.map((operation) => ({
  operation,
  text: [operation.name, operation.id, operation.description, ...operation.aliases].join(' ').toLowerCase(),
}));

export function OperationsExplorer() {
  const id = useId();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [input, setInput] = useState('');
  const terms = query.toLowerCase().trim().split(/\s+/);
  const matches = searchIndex.filter(({ text }) => terms.every((term) => text.includes(term)))
    .map(({ operation }) => operation);
  const groups = new Map<string, Operation[]>();
  for (const operation of matches) {
    const items = groups.get(operation.category) ?? [];
    items.push(operation);
    groups.set(operation.category, items);
  }
  const operation = matches.find((item) => item.id === selected);

  return (
    <section className="sdk-tool" aria-label="Operations Explorer">
      <div className="sdk-grid sdk-selectors">
        <label htmlFor={id + '-search'}>
          Search operations
          <input id={id + '-search'} type="search" value={query}
            onChange={(event) => setQuery(event.currentTarget.value)} />
        </label>
        <div>
          <label htmlFor={id + '-operation'}>Operation</label>
          <select id={id + '-operation'} value={operation?.id ?? ''}
            onChange={(event) => setSelected(event.currentTarget.value)}>
            <option value="">Choose an operation</option>
            {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([category, items]) => (
              <optgroup key={category} label={category}>
                {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
      </div>
      <p role="status">{matches.length} {matches.length === 1 ? 'operation' : 'operations'}</p>
      {operation && <>
        <h2>{operation.name}</h2>
        <p>{operation.description}</p>
        <p><code>{operation.id}</code> · {operation.category}</p>
        {!!operation.aliases.length && <p>Aliases {operation.aliases.join(', ')}</p>}
        <p><a href={withBase('/operations/' + operation.id + '.html')}>Operation reference</a></p>
        {operation.isFlowControl && <p>This operation controls a recipe. Add the surrounding steps with
          <code> DecodeBox.bake()</code> when the operation requires them.</p>}
        <OperationRunner key={operation.id} operation={operation} input={input}
          onInputChange={setInput} runLabel="Run operation" />
      </>}
    </section>
  );
}
