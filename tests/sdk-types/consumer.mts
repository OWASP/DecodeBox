import DecodeBox, {
  type Input,
  type Step,
  type BakeResult,
  type Analysis,
  type OperationDef,
  type CodecDirection,
  type CodecMetadata,
  type InverseResult,
  getInverse,
} from '../../dist/sdk/decodebox.mjs';

const input: Input = 'SGVsbG8=';
const step: Step = { opId: 'from-base64' };

const inverseResult: InverseResult = getInverse({
  opId: 'rot13',
  args: { Amount: 5 },
});
const inverseFromDefault: InverseResult = DecodeBox.getInverse(step);

const operations: OperationDef[] = DecodeBox.listOperations();
const operation: OperationDef | null = DecodeBox.getOperation('to-base64');

const direction: CodecDirection = 'encode';
const codec: CodecMetadata = {
  directions: [direction, 'decode'],
  directionArgument: 'Mode',
};
const codecOperation: OperationDef = { ...operation!, codec };

const bakeResult: BakeResult = await DecodeBox.bake(input, [step]);
const analysisResult: Analysis = await DecodeBox.analyse(input);

void [input, step, operations, operation, codec, codecOperation, bakeResult, analysisResult, inverseResult, inverseFromDefault];
