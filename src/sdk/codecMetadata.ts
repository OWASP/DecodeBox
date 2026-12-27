import type { OperationDef } from '../engine/types';

export type { CodecDirection } from '../engine/types';

type CodecOperation = Pick<OperationDef, 'codec' | 'args'>;

export function codecModeArgument(operation: CodecOperation) {
  const name = operation.codec?.directionArgument;
  if (!name) return undefined;

  return operation.args.find((arg) => arg.name === name);
}

export function codecDirections(operation: CodecOperation) {
  return operation.codec?.directions ?? [];
}
