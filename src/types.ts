import type { ConfidenceDetails } from "./evals/classification-confidence.js";
import type { RetrievalDetails } from "./evals/retrieval.js";
import type { FaithfulnessDetails } from "./evals/faithfulness.js";
import type { EvaluatorReporter } from "./reporters/types.js";
export interface EvaluationResult<V> {
  value: V;
  explanation?: string;
  measurements?: Record<string, number>;
  confidence?: ConfidenceDetails;
  retrieval?: RetrievalDetails;
  faithfulness?: FaithfulnessDetails;
  classification?: {
    labels: readonly string[];
    expected: string;
    predicted: string;
    positive?: string;
  };
}
export interface Evaluator<I, V> {
  /** Stable reporter identity, persisted in evaluation records. */
  reporter?: string;
  name: string;
  evaluate(
    input: I,
    context: { signal: AbortSignal },
  ): EvaluationResult<V> | Promise<EvaluationResult<V>>;
}
export interface EvaluationRecord {
  reporter?: string;
  name: string;
  status: "completed" | "error";
  durationMs: number;
  result?: EvaluationResult<unknown>;
  error?: string;
}
export interface TestContext {
  signal: AbortSignal;
  evaluate<I, V>(
    evaluator: Evaluator<I, V>,
    input: I,
  ): Promise<EvaluationResult<V>>;
}
export type TestFunction = (context: TestContext) => void | Promise<void>;
export interface CaseResult {
  id: string;
  name: string;
  file?: string;
  attempt: number;
  status: "passed" | "failed" | "error" | "skipped" | "todo";
  durationMs: number;
  evaluations: EvaluationRecord[];
  error?: string;
}
export interface RunReport {
  version: 1;
  startedAt: string;
  durationMs: number;
  cases: CaseResult[];
  errors: string[];
}
export type ProgressEvent =
  | {
      type: "case:start" | "case:end";
      current: number;
      total: number;
      test: CaseResult;
    }
  | {
      type: "run:end";
      current: number;
      total: number;
      errors: readonly string[];
    };
export interface Config {
  /** CLI progress is enabled by default when the console reporter is selected. */
  progress?: boolean;
  /** Override the default evaluator reporter list (include defaults to extend it). */
  evaluatorReporters?: readonly EvaluatorReporter[];
  include?: string[];
  timeout?: number;
  repeat?: number;
  grep?: string;
  allowOnly?: boolean;
  reporters?: Array<
    ["console"] | ["json" | "html", { output: string; title?: string }]
  >;
}
export function defineConfig(config: Config): Config {
  return config;
}
export function defineEvaluator<I, V>(
  evaluator: Evaluator<I, V>,
): Evaluator<I, V> {
  return evaluator;
}
