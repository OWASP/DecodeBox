import { useId, useState } from 'react';
import { INVERSES, rewrap } from '../../src/engine/core/rewrap';
import { codecDirections, codecModeArgument, type CodecDirection } from '../../src/sdk/codecMetadata';
import catalogue from '../generated/operations.json';
import { OperationRunner } from './OperationRunner';
import type { Operation, OperationArg } from './sdk';

const operations = catalogue as Operation[];
const codecs = operations.flatMap((operation) =>
  codecDirections(operation).map((direction) => ({ operation, direction })));
const getPartner = (id: string, mode: CodecDirection) => codecs.find(
  ({ operation, direction }) => operation.id === id && direction !== mode,
);

export function CodecLab() {
  const id = useId();
  const [mode, setMode] = useState<CodecDirection>('encode');
  const [selectedId, setSelectedId] = useState('');
  const [input, setInput] = useState('');
  const [inverseArgs, setInverseArgs] = useState<OperationArg[]>();
  const choices = codecs.filter((item) => item.direction === mode).map((item) => item.operation);
  const operation = choices.find((item) => item.id === selectedId);
  const inverseId = operation && INVERSES[operation.id]?.op;
  const partner = inverseId && getPartner(inverseId, mode);
  const modeArgument = operation && codecModeArgument(operation);
  const initialArgs = (inverseArgs ?? operation?.args)?.map((argument) => {
    if (argument.name !== modeArgument?.name) return argument;
    return { ...argument, value: argument.options?.find((option) => option.toLowerCase() === mode) ?? argument.value };
  });

  function swap(output: string, args: OperationArg[]) {
    if (!operation || !partner) return;
    const inverse = rewrap(
      [{ uid: 'codec', opId: operation.id, args, disabled: false }], operations, () => 'inverse',
    );
    if (!inverse.ok) return;
    const step = inverse.steps[0];
    if (!step) return;
    setInput(output);
    setMode(partner.direction);
    setSelectedId(step.opId);
    setInverseArgs(step.args);
  }

  return (
    <section className="sdk-tool" aria-label="Encoding and Decoding Lab">
      <div className="sdk-grid sdk-selectors">
        <fieldset className="sdk-mode">
          <legend>Mode</legend>
          {(['encode', 'decode'] as const).map((direction) => (
            <label key={direction}>
              <input type="radio" name={id + '-mode'} checked={mode === direction}
                onChange={() => {
                  setMode(direction);
                  if (!modeArgument) setSelectedId('');
                  setInverseArgs(undefined);
                }} />
              {direction === 'encode' ? 'Encode' : 'Decode'}
            </label>
          ))}
        </fieldset>
        <div>
          <label htmlFor={id + '-format'}>Format</label>
          <select id={id + '-format'} value={operation?.id ?? ''}
            onChange={(event) => { setSelectedId(event.currentTarget.value); setInverseArgs(undefined); }}>
            <option value="">Choose a format</option>
            {choices.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>
      </div>
      {operation && <>
        <p>{operation.description}</p>
        <OperationRunner key={mode + ':' + operation.id} operation={operation} input={input} onInputChange={setInput}
          modeArgument={modeArgument?.name}
          runLabel={mode === 'encode' ? 'Encode' : 'Decode'} initialArgs={initialArgs}
          onSwap={partner ? swap : undefined} />
      </>}
    </section>
  );
}
