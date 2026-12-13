import type { EvaluationResult, Evaluator, RunReport } from "../types.js";
import { confusionMatrices, type Matrix } from "../metrics.js";

export interface ClassificationInput<L extends string> {
  expected: L;
  predicted: L;
}
export interface ClassificationOptions<L extends string> {
  labels: readonly L[];
  /** Required for binary positive-class metrics; never inferred from label order. */
  positive?: NoInfer<L>;
  /** Use a distinct name for each task or experiment. */
  name?: string;
}
export interface ClassificationEvaluator<L extends string> extends Evaluator<
  ClassificationInput<L>,
  boolean
> {
  /** Summarizes completed observations matching this evaluator's definition. */
  summarize(report: RunReport): Matrix;
}
export function classification<const L extends string>(
  options: ClassificationOptions<L>,
): ClassificationEvaluator<L> {
  if (
    options.labels.length < 2 ||
    new Set(options.labels).size !== options.labels.length
  )
    throw new Error("Provide at least two unique labels");
  if (
    options.labels.some(
      (label) => typeof label !== "string" || label.trim().length === 0,
    )
  )
    throw new Error("Labels must be nonempty strings");
  const labels = Object.freeze([...options.labels]);
  const positive: L | undefined = options.positive;
  if (positive !== undefined && !labels.includes(positive))
    throw new Error("Positive label is not in labels");
  if (positive !== undefined && labels.length !== 2)
    throw new Error(
      "A positive label is only supported for binary classification",
    );
  const name = options.name ?? "classification";
  if (typeof name !== "string" || !name.trim())
    throw new Error("Evaluator name must be nonempty");
  return {
    name,
    reporter: "classification",
    evaluate({
      expected,
      predicted,
    }: ClassificationInput<L>): EvaluationResult<boolean> {
      if (!labels.includes(expected) || !labels.includes(predicted))
        throw new Error("Unknown classification label");
      return {
        value: expected === predicted,
        explanation:
          expected === predicted
            ? `Correct: ${expected}`
            : `Expected ${expected}; predicted ${predicted}`,
        classification: { labels: [...labels], expected, predicted, positive },
      };
    },
    summarize(report: RunReport): Matrix {
      const matrices = confusionMatrices(report, [{ name, labels, positive }]);
      return matrices.find(
        (matrix) =>
          matrix.name === name &&
          matrix.positive === positive &&
          JSON.stringify(matrix.labels) === JSON.stringify(labels),
      )!;
    },
  };
}
