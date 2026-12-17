import DecodeBox, {
  type Input,
  type Step,
  type BakeResult,
  type Analysis,
  type OperationDef,
} from '../../dist/sdk/decodebox.mjs';

const input: Input = 'SGVsbG8=';
const step: Step = { opId: 'from-base64' };

const operations: OperationDef[] = DecodeBox.listOperations();
const operation: OperationDef | null = DecodeBox.getOperation('to-base64');

const bakeResult: BakeResult = await DecodeBox.bake(input, [step]);
const analysisResult: Analysis = await DecodeBox.analyse(input);

void [input, step, operations, operation, bakeResult, analysisResult];
