# Checking confidence and choosing a cutoff

[Documentation index](README.md)

A classifier can return a category and a probability. A probability of 0.8 for “answer” means the application estimates an 80% chance that “answer” is the correct category. Across many comparable predictions near 0.8, roughly 80% should actually be “answer”.

`classificationConfidence` checks those probabilities against known categories. It supports **two categories**. It uses the same runner and assertions as the other evaluators, and produces its own console, JSON and HTML reports. This feature is unreleased.

## Write a test

```ts
import { describe, it, afterEval, expect } from "@bigmeech/parafin";
import { classificationConfidence } from "@bigmeech/parafin/evals/classification-confidence";

const confidence = classificationConfidence({
  name: "Answerability",
  labels: ["decline", "answer"],
  positive: "answer",
  threshold: 0.5,
  bins: 5,
});

const cases = [
  { id: "unsupported", expected: "decline", probability: 0.1 },
  { id: "supported", expected: "answer", probability: 0.8 },
] as const;

describe("Answerability probabilities", () => {
  it.each(cases)("$id", async (row, { evaluate }) => {
    await evaluate(confidence, row);
  });

  afterEval(({ report }) => {
    const summary = confidence.summarize(report);
    expect(summary.samples).toBe(cases.length);
    expect(summary.errors).toBe(0);
    expect(summary.brierScore).toBeLessThanOrEqual(0.1);
  });
});
```

The probabilities above are synthetic. In a real test, get them from your application and supply independently decided expected categories. A model's self-reported confidence is not automatically a reliable probability; this evaluator measures how it behaves on your labelled examples.

`probability` always means **probability of the configured positive category**, even when the model predicts the other category. Do not pass confidence in whichever category was chosen.

## Read the scores

| Score                      | What it tells you                                                                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brierScore`               | Squared distance between the probability and the outcome (1 for positive, 0 for negative). Lower is better; 0 is perfect and 1 is the worst binary score.  |
| `logLoss`                  | Penalizes confident mistakes strongly. Lower is better.                                                                                                    |
| `expectedCalibrationError` | Groups predictions into probability ranges, then compares their average probability with the actual fraction of positives. Lower is better.                |
| `rocAuc`                   | How often a positive example scores above a negative example. 1 is perfect ordering, 0.5 is chance-level pairwise ordering, and 0 is completely reversed.  |
| `averagePrecision`         | Summarizes precision as more positives are found while lowering the cutoff. Higher is better; the proportion of positives matters when comparing datasets. |

Good ordering does not guarantee reliable probabilities. Brier score and log loss measure overall probability quality, not calibration alone. Calibration error depends on the chosen bins and sample size; inspect bin counts before drawing conclusions.

## Compare cutoffs

`threshold` defaults to `0.5`. Probabilities **greater than or equal to** it predict positive. The evaluator returns `value.predicted`, `value.correct`, `value.brierScore` and `value.logLoss` for each observation. You can assert these per item, or record all observations and assert summary metrics afterwards.

The summary's `selected` field contains the results for your configured cutoff. `thresholds` contains the all-negative operating point followed by each distinct observed probability in descending order. Tied scores enter together. The all-negative point uses `threshold: null`, meaning “predict none”, not a numeric cutoff of zero.

Each row includes TP, FP, TN, FN, accuracy, precision, recall, specificity, false-positive rate and F1. See [classification](classification.md) for explanations of those terms.

Choose a cutoff using validation data, then evaluate it on a separate test set. This evaluator shows the tradeoffs; it does not automatically pick a “best” cutoff on the data being scored.

## Explore the report

The dedicated report includes:

- An ROC curve: false-positive rate versus recall.
- A precision–recall step curve.
- A calibration plot with a diagonal showing ideal agreement.
- An expandable threshold table, including your configured cutoff.
- Calibration bin counts and individual predictions.

Empty or single-class datasets show unavailable metrics as `N/A`. Plots have labels and the same values are available in tables and JSON. Run the repository example with `npm run demo:confidence`, then `npx parafin serve reports` to browse generated reports over HTTP.

## API reference

Factory: `classificationConfidence(options)`; also exported from `@bigmeech/parafin/evals`.

| Option      | Default                     | Requirement                                                    |
| ----------- | --------------------------- | -------------------------------------------------------------- |
| `labels`    | Required                    | Exactly two unique, nonempty strings                           |
| `positive`  | Required                    | One of those labels; never inferred from order                 |
| `name`      | `classification-confidence` | Nonempty string; use different names for different experiments |
| `threshold` | `0.5`                       | Finite number from 0 through 1                                 |
| `bins`      | `10`                        | Integer from 1 through 100                                     |

Input: `{ expected, probability }`. Expected must be a configured label; probability must be a finite number from 0 through 1. Invalid inputs become evaluation errors in the shared runner. Cancellation is checked before evaluation.

`evaluator.summarize(report)` returns a `ConfidenceSummary`, including zero samples and null metrics when there are no observations. `confidenceSummaries(report)` returns groups for the dedicated reporter. Its optional second argument seeds groups with `{ name, definition }`, where a definition supplies labels, positive category, threshold and bins.

Summary fields: `name`, `definition`, `samples`, `errors`, `brierScore`, `logLoss`, `expectedCalibrationError`, `rocAuc`, `averagePrecision`, `selected`, `thresholds`, `calibration`, and `cases`. Each case includes its test ID/name, expected and predicted categories, probability, and correctness.

Exported types: `ClassificationConfidenceOptions`, `ClassificationConfidenceInput`, `ClassificationConfidenceEvaluator`, `ConfidenceValue`, `ConfidenceDefinition`, `ConfidenceDetails`, `ConfidenceSummary`, `ThresholdMetrics`, and `CalibrationBin`. The reporter export is `classificationConfidenceReporter`, with stable ID `classification-confidence`.

## Calculation conventions

- Each completed evaluation has equal weight. Repeats count separately; failed assertions do not discard recorded predictions. Execution errors are counted separately and excluded from metrics.
- The summary recomputes metrics from saved input metadata. Conflicting label order, positive category, cutoff or bin count under the same name is rejected. Error-only groups have no definition unless seeded.
- ROC AUC uses trapezoids between tied-score operating points. Both categories must be present, otherwise it is null.
- Average precision is the sum of each recall increase multiplied by precision at that threshold. It is not trapezoidal PR area. With no positives it is null; with only positives it is 1. See the [average precision definition](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.average_precision_score.html).
- Log loss uses natural logarithms and clips probabilities to `[1e-15, 1 - 1e-15]` only for that calculation. Confident mistakes remain finite in JSON. Brier scores, thresholds and bins use the original probability.
- Calibration bins have equal width: `[lower, upper)`, except the final bin includes 1. Empty bin averages are null. Calibration error is the count-weighted absolute difference between mean probability and positive fraction.
- Zero denominators produce null; no observations produce null aggregate metrics. These are not silently treated as zero.

Multiclass probabilities, multilabel classification, sample weights, confidence intervals and automatic probability calibration are not supported by this strategy.
