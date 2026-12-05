import { INVERSES } from '../engine/core/rewrap';
import type { OperationDef } from '../engine/types';

export type CodecDirection = 'encode' | 'decode';
type CodecOperation = Pick<OperationDef, 'id' | 'category' | 'args'>;

export function codecModeArgument(operation: CodecOperation) {
  return operation.args.find((arg) =>
    (arg.name === 'Mode' || arg.name === 'Direction') && arg.type === 'option' &&
    arg.options?.some((option) => option.toLowerCase() === 'encode') &&
    arg.options.some((option) => option.toLowerCase() === 'decode'));
}

// The catalogue uses To/From for format conversions and Encode/Decode for codecs.
// Some operations select the direction through an option in the same catalogue.
export function codecDirections(operation: CodecOperation): CodecDirection[] {
  const { id, category } = operation;
  if (codecModeArgument(operation)) return ['encode', 'decode'];
  if (category === 'Data format' || Object.hasOwn(INVERSES, id)) {
    if (/^to-|(?:^|-)escape(?:-|$)/.test(id)) return ['encode'];
    if (/^from-|(?:^|-)unescape(?:-|$)/.test(id)) return ['decode'];
  }
  if (/(?:^|-)(?:encod(?:e|er|ing)|serialize)(?:-|$)/.test(id)) return ['encode'];
  if (/(?:^|-)(?:decod(?:e|er|ing)|deserialize)(?:-|$)/.test(id)) return ['decode'];
  return [];
}
