import type { EvaluationResult, Evaluator, RunReport } from "../types.js";

export interface ClassificationConfidenceOptions<L extends string> {
  labels: readonly L[];
  positive: NoInfer<L>;
  name?: string;
  threshold?: number;
  bins?: number;
}
export interface ClassificationConfidenceInput<L extends string> {
  expected: L;
  /** Probability of the configured positive label, not of the predicted label. */
  probability: number;
}
export interface ConfidenceDefinition {
  labels: string[];
  positive: string;
  threshold: number;
  bins: number;
}
export interface ConfidenceDetails extends ConfidenceDefinition {
  expected: string;
  probability: number;
}
export interface ConfidenceValue<L extends string> {
  predicted: L;
  correct: boolean;
  brierScore: number;
  logLoss: number;
}
export interface ThresholdMetrics {
  /** null is the all-negative operating point, above every observed score. */
  threshold: number | null;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  accuracy: number | null;
  precision: number | null;
  recall: number | null;
  specificity: number | null;
  falsePositiveRate: number | null;
  f1: number | null;
}
export interface CalibrationBin {
  lower: number;
  upper: number;
  count: number;
  meanProbability: number | null;
  positiveRate: number | null;
}
export interface ConfidenceSummary {
  name: string;
  definition: ConfidenceDefinition | null;
  samples: number;
  errors: number;
  brierScore: number | null;
  logLoss: number | null;
  expectedCalibrationError: number | null;
  rocAuc: number | null;
  averagePrecision: number | null;
  selected: ThresholdMetrics | null;
  thresholds: ThresholdMetrics[];
  calibration: CalibrationBin[];
  cases: {
    caseId: string;
    name: string;
    expected: string;
    probability: number;
    predicted: string;
    correct: boolean;
  }[];
}
export interface ClassificationConfidenceEvaluator<
  L extends string,
> extends Evaluator<ClassificationConfidenceInput<L>, ConfidenceValue<L>> {
  summarize(report: RunReport): ConfidenceSummary;
}
const probability = (p: number) => {
  if (!Number.isFinite(p) || p < 0 || p > 1)
    throw new Error(
      "Probability and threshold must be finite numbers from 0 to 1",
    );
  return p;
};
function definition(options: ConfidenceDefinition): ConfidenceDefinition {
  if (
    !Array.isArray(options.labels) ||
    options.labels.length !== 2 ||
    new Set(options.labels).size !== 2 ||
    Array.from(options.labels).some((l) => typeof l !== "string" || !l.trim())
  )
    throw new Error("Provide exactly two unique nonempty labels");
  if (!options.labels.includes(options.positive))
    throw new Error("Positive label must be one of the labels");
  if (!Number.isInteger(options.bins) || options.bins < 1 || options.bins > 100)
    throw new Error("bins must be an integer from 1 to 100");
  return {
    labels: [...options.labels],
    positive: options.positive,
    threshold: probability(options.threshold),
    bins: options.bins,
  };
}
function details(
  input: ClassificationConfidenceInput<string>,
  config: ConfidenceDefinition,
): ConfidenceDetails {
  if (!config.labels.includes(input.expected))
    throw new Error("Unknown expected label");
  return {
    ...config,
    labels: [...config.labels],
    expected: input.expected,
    probability: probability(input.probability),
  };
}
function measure(data: ConfidenceDetails): ConfidenceValue<string> {
  const target = Number(data.expected === data.positive);
  const p = Math.max(1e-15, Math.min(1 - 1e-15, data.probability));
  const predicted =
    data.probability >= data.threshold
      ? data.positive
      : data.labels.find((l) => l !== data.positive)!;
  return {
    predicted,
    correct: predicted === data.expected,
    brierScore: (data.probability - target) ** 2,
    logLoss: -(target ? Math.log(p) : Math.log1p(-p)),
  };
}
const divide = (n: number, d: number) => (d ? n / d : null);
function point(
  threshold: number | null,
  tp: number,
  fp: number,
  positives: number,
  negatives: number,
): ThresholdMetrics {
  const fn = positives - tp,
    tn = negatives - fp;
  return {
    threshold,
    tp,
    fp,
    tn,
    fn,
    accuracy: divide(tp + tn, positives + negatives),
    precision: divide(tp, tp + fp),
    recall: divide(tp, positives),
    specificity: divide(tn, negatives),
    falsePositiveRate: divide(fp, negatives),
    f1: divide(2 * tp, 2 * tp + fp + fn),
  };
}
function summarize(
  name: string,
  config: ConfidenceDefinition | null,
  rows: ConfidenceSummary["cases"],
  errors: number,
): ConfidenceSummary {
  const samples = rows.length;
  const result: ConfidenceSummary = {
    name,
    definition: config,
    samples,
    errors,
    brierScore: null,
    logLoss: null,
    expectedCalibrationError: null,
    rocAuc: null,
    averagePrecision: null,
    selected: null,
    thresholds: [],
    calibration: [],
    cases: rows,
  };
  if (!config) return result;
  result.calibration = Array.from({ length: config.bins }, (_, i) => ({
    lower: i / config.bins,
    upper: (i + 1) / config.bins,
    count: 0,
    meanProbability: null,
    positiveRate: null,
  }));
  const positives = rows.filter((r) => r.expected === config.positive).length;
  const negatives = samples - positives;
  const selected = rows.filter((r) => r.probability >= config.threshold);
  const selectedTp = selected.filter(
    (r) => r.expected === config.positive,
  ).length;
  result.selected = point(
    config.threshold,
    selectedTp,
    selected.length - selectedTp,
    positives,
    negatives,
  );
  if (!samples) return result;
  let brier = 0,
    loss = 0;
  const sums = Array.from({ length: config.bins }, () => ({ p: 0, y: 0 }));
  for (const row of rows) {
    const value = measure(details(row, config));
    brier += value.brierScore;
    loss += value.logLoss;
    const index = Math.min(
      config.bins - 1,
      Math.floor(row.probability * config.bins),
    );
    result.calibration[index]!.count++;
    sums[index]!.p += row.probability;
    sums[index]!.y += Number(row.expected === config.positive);
  }
  result.brierScore = brier / samples;
  result.logLoss = loss / samples;
  result.expectedCalibrationError = 0;
  result.calibration.forEach((bin, i) => {
    if (!bin.count) return;
    bin.meanProbability = sums[i]!.p / bin.count;
    bin.positiveRate = sums[i]!.y / bin.count;
    result.expectedCalibrationError! +=
      (bin.count / samples) * Math.abs(bin.meanProbability - bin.positiveRate);
  });
  const ranked = [...rows].sort((a, b) => b.probability - a.probability);
  let tp = 0,
    fp = 0,
    auc = 0,
    ap = 0;
  result.thresholds.push(point(null, 0, 0, positives, negatives));
  for (let i = 0; i < ranked.length;) {
    const threshold = ranked[i]!.probability;
    const previousTp = tp,
      previousFp = fp;
    do {
      if (ranked[i]!.expected === config.positive) tp++;
      else fp++;
      i++;
    } while (i < ranked.length && ranked[i]!.probability === threshold);
    result.thresholds.push(point(threshold, tp, fp, positives, negatives));
    // Tied scores enter together: no arbitrary ordering advantage.
    auc += ((fp - previousFp) * (tp + previousTp)) / 2;
    ap += ((tp - previousTp) * tp) / (tp + fp);
  }
  result.rocAuc = divide(auc, positives * negatives);
  result.averagePrecision = divide(ap, positives);
  return result;
}
export function confidenceSummaries(
  report: RunReport,
  definitions: { name: string; definition: ConfidenceDefinition }[] = [],
): ConfidenceSummary[] {
  const groups = new Map<
    string,
    {
      config: ConfidenceDefinition | null;
      rows: ConfidenceSummary["cases"];
      errors: number;
    }
  >();
  const groupFor = (name: string, config: ConfidenceDefinition | null) => {
    let group = groups.get(name);
    if (!group) {
      group = { config, rows: [], errors: 0 };
      groups.set(name, group);
    }
    if (config) {
      if (
        group.config &&
        JSON.stringify(group.config) !== JSON.stringify(config)
      )
        throw new Error(
          `Conflicting confidence definitions for ${name}; use distinct names`,
        );
      group.config = config;
    }
    return group;
  };
  for (const d of definitions) groupFor(d.name, definition(d.definition));
  for (const item of report.cases)
    for (const record of item.evaluations) {
      if (record.reporter !== "classification-confidence") continue;
      if (record.status === "error") {
        groupFor(record.name, null).errors++;
        continue;
      }
      const saved = record.result?.confidence;
      if (!saved)
        throw new Error("Missing confidence details in completed record");
      const config = definition(saved),
        data = details(saved, config),
        value = measure(data);
      groupFor(record.name, config).rows.push({
        caseId: item.id,
        name: item.name,
        expected: data.expected,
        probability: data.probability,
        predicted: value.predicted,
        correct: value.correct,
      });
    }
  return [...groups].map(([name, g]) =>
    summarize(name, g.config, g.rows, g.errors),
  );
}
export function classificationConfidence<const L extends string>(
  options: ClassificationConfidenceOptions<L>,
): ClassificationConfidenceEvaluator<L> {
  const name = options.name ?? "classification-confidence";
  if (typeof name !== "string" || !name.trim())
    throw new Error("Evaluator name must be nonempty");
  const config = definition({
    labels: [...options.labels],
    positive: options.positive,
    threshold: options.threshold ?? 0.5,
    bins: options.bins ?? 10,
  });
  return {
    name,
    reporter: "classification-confidence",
    evaluate(input, { signal }): EvaluationResult<ConfidenceValue<L>> {
      signal.throwIfAborted();
      const data = details(input, config);
      return { value: measure(data) as ConfidenceValue<L>, confidence: data };
    },
    summarize(report) {
      return confidenceSummaries(report, [{ name, definition: config }]).find(
        (s) => s.name === name,
      )!;
    },
  };
}
