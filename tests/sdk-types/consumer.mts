import DecodeBox, {
  type Input,
  type Step,
  type BakeResult,
  type Analysis,
  type OperationDef,
} from '../../dist/sdk/decodebox.mjs';

const input: Input = 'SGVsbG8=';
const step: Step = { opId: 'base64-decode' };

const operations: OperationDef[] = DecodeBox.listOperations();
const operation: OperationDef | null = DecodeBox.getOperation('to-base64');

type BakeReturn = Awaited<ReturnType<typeof DecodeBox.bake>>;
type AnalysisReturn = Awaited<ReturnType<typeof DecodeBox.analyse>>;

const bakeResult: BakeResult = null as unknown as BakeReturn;
const analysisResult: Analysis = null as unknown as AnalysisReturn;

void [input, step, operations, operation, bakeResult, analysisResult];
