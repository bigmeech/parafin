import type { RunReport } from "./types.js";
export interface ClassificationDefinition {
  name: string;
  labels: readonly string[];
  positive?: string;
}
export interface ClassMetrics {
  label: string;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  support: number;
}
export interface AverageMetrics {
  precision: number | null;
  recall: number | null;
  f1: number | null;
}
export interface Matrix {
  name: string;
  labels: string[];
  positive?: string;
  counts: number[][];
  samples: number;
  accuracy: number | null;
  perClass: ClassMetrics[];
  macro: AverageMetrics;
  micro: AverageMetrics;
  weighted: AverageMetrics;
  balancedAccuracy: number | null;
  binary:
    | (ClassMetrics & {
        specificity: number | null;
        falsePositiveRate: number | null;
        falseNegativeRate: number | null;
        negativePredictiveValue: number | null;
      })
    | null;
  cases: Array<{ caseId: string; expected: string; predicted: string }>;
}
const ratio = (a: number, b: number) => (b === 0 ? null : a / b);
const emptyAverage = (): AverageMetrics => ({
  precision: null,
  recall: null,
  f1: null,
});
const key = (definition: ClassificationDefinition) =>
  JSON.stringify([
    definition.name,
    definition.labels,
    definition.positive ?? null,
  ]);
function createMatrix(definition: ClassificationDefinition): Matrix {
  const { name, labels, positive } = definition;
  if (
    labels.length < 2 ||
    new Set(labels).size !== labels.length ||
    labels.some((label) => typeof label !== "string" || !label.trim())
  )
    throw new Error("Invalid classification labels");
  if (
    positive !== undefined &&
    (labels.length !== 2 || !labels.includes(positive))
  )
    throw new Error("Invalid binary positive label");
  return {
    name,
    labels: [...labels],
    positive,
    counts: labels.map(() => labels.map(() => 0)),
    samples: 0,
    accuracy: null,
    perClass: [],
    macro: emptyAverage(),
    micro: emptyAverage(),
    weighted: emptyAverage(),
    balancedAccuracy: null,
    binary: null,
    cases: [],
  };
}
/** Rows are actual, columns predicted. Undefined per-class values are excluded from averages. */
export function confusionMatrices(
  report: RunReport,
  definitions: readonly ClassificationDefinition[] = [],
): Matrix[] {
  const groups = new Map<string, Matrix>();
  for (const definition of definitions)
    groups.set(key(definition), createMatrix(definition));
  for (const test of report.cases)
    for (const evaluation of test.evaluations) {
      const observation = evaluation.result?.classification;
      if (evaluation.status !== "completed" || !observation) continue;
      const definition = {
        name: evaluation.name,
        labels: observation.labels,
        positive: observation.positive,
      };
      const groupKey = key(definition);
      let matrix = groups.get(groupKey);
      if (!matrix) {
        matrix = createMatrix(definition);
        groups.set(groupKey, matrix);
      }
      const actual = matrix.labels.indexOf(observation.expected),
        predicted = matrix.labels.indexOf(observation.predicted);
      if (actual < 0 || predicted < 0)
        throw new Error("Invalid classification observation");
      matrix.counts[actual]![predicted]!++;
      matrix.samples++;
      matrix.cases.push({
        caseId: test.id,
        expected: observation.expected,
        predicted: observation.predicted,
      });
    }
  for (const matrix of groups.values()) {
    const correct = matrix.counts.reduce((sum, row, i) => sum + row[i]!, 0);
    matrix.accuracy = ratio(correct, matrix.samples);
    matrix.perClass = matrix.labels.map((label, i) => {
      const tp = matrix.counts[i]![i]!,
        support = matrix.counts[i]!.reduce((a, b) => a + b, 0);
      const fn = support - tp,
        fp = matrix.counts.reduce((sum, row) => sum + row[i]!, 0) - tp;
      return {
        label,
        tp,
        fp,
        fn,
        tn: matrix.samples - tp - fp - fn,
        support,
        precision: ratio(tp, tp + fp),
        recall: ratio(tp, tp + fn),
        f1: ratio(2 * tp, 2 * tp + fp + fn),
      };
    });
    for (const metric of ["precision", "recall", "f1"] as const) {
      const defined = matrix.perClass.filter((row) => row[metric] !== null);
      matrix.macro[metric] = ratio(
        defined.reduce((sum, row) => sum + row[metric]!, 0),
        defined.length,
      );
      matrix.weighted[metric] = ratio(
        defined.reduce((sum, row) => sum + row[metric]! * row.support, 0),
        defined.reduce((sum, row) => sum + row.support, 0),
      );
      // Single-label micro precision, recall and F1 all equal overall accuracy.
      matrix.micro[metric] = matrix.accuracy;
    }
    matrix.balancedAccuracy = matrix.macro.recall;
    if (matrix.positive !== undefined) {
      const positive = matrix.perClass.find(
        (row) => row.label === matrix.positive,
      )!;
      const { tp, tn, fp, fn } = positive;
      matrix.binary = {
        ...positive,
        specificity: ratio(tn, tn + fp),
        falsePositiveRate: ratio(fp, fp + tn),
        falseNegativeRate: ratio(fn, fn + tp),
        negativePredictiveValue: ratio(tn, tn + fn),
      };
    }
  }
  return [...groups.values()];
}
