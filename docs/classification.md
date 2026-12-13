# Classification tutorial

[Documentation index](README.md)

Classification compares one expected label and one predicted label per observation. The current implementation supports binary and multiclass single-label problems. It does not accept probability vectors or multiple simultaneous labels.

## Build a small answerability benchmark

Save as `evals/answerability.eval.ts`:

```ts
import { describe, it, afterEval, expect } from "parafin";
import { classification } from "parafin/evals/classification";

const decision = classification({
  name: "Answerability demo",
  labels: ["answer", "abstain"],
  positive: "answer",
});

const cases = [
  { id: "supported", expected: "answer", predicted: "answer" },
  { id: "unsupported", expected: "abstain", predicted: "abstain" },
  { id: "missed evidence", expected: "answer", predicted: "abstain" },
  { id: "second supported", expected: "answer", predicted: "answer" },
] as const;

describe("Answerability benchmark", () => {
  it.each(cases)("$id", async (row, { evaluate }) => {
    await evaluate(decision, {
      expected: row.expected,
      predicted: row.predicted,
    });
  });

  afterEval(({ report }) => {
    const summary = decision.summarize(report);
    expect(summary.samples).toBe(cases.length);
    expect(summary.accuracy).toBeGreaterThanOrEqual(0.75);
    expect(summary.binary!.recall).toBeGreaterThanOrEqual(0.6);
  });
});
```

The predictions above are fixed teaching data. In a real benchmark, call your classifier to obtain `predicted`. Labels must come from an independent expected dataset, not be copied from the model's own predictions.

One prediction is wrong, but the benchmark meets its explicit aggregate thresholds. There is no per-case correctness assertion in this example. Add `expect(result.value).toBe(true)` after `evaluate` when every individual prediction must be right.

## Read the matrix

Rows are actual labels; columns are predicted labels, both in configured order. The example produces:

| Actual / predicted | answer | abstain |
| ------------------ | -----: | ------: |
| answer             |      2 |       1 |
| abstain            |      0 |       1 |

With `answer` explicitly positive: TP=2, FP=0, FN=1, TN=1. Accuracy is 3/4, precision is 1, recall is 2/3 and F1 is 0.8. These are measurements of the fixture, not recommended production thresholds.

Omit `positive` for multiclass evaluation or when you do not need binary-specific metrics. Do not infer a positive label from order: the library requires it explicitly for `binary` output and only allows it with two labels.

## Aggregate metrics

- Precision: TP / (TP + FP).
- Recall: TP / (TP + FN).
- F1: 2TP / (2TP + FP + FN).
- Support: actual observations of the class.
- Macro average: unweighted mean of defined per-class values.
- Weighted average: mean weighted by actual support, renormalized among classes with defined values.
- Micro precision, recall and F1: pooled counts; all equal accuracy for exhaustive single-label classification.
- Balanced accuracy: mean recall across classes with actual support.
- Binary specificity: TN / (TN + FP); FPR: FP / (FP + TN); FNR: FN / (FN + TP); NPV: TN / (TN + FN).

A zero denominator yields `null`, not zero or a perfect score. Undefined values are excluded from averages. This convention differs from libraries that replace undefined values with zero. Numeric Parafin assertions reject null/undefined metrics, including under `.not`.

## Reports and grouping

`summarize(report)` is a pure summary of matching observations. With no observations it still returns the configured matrix shape, zero counts and null metrics. Group identity includes name, label order and positive label; keep experiment names distinct.

The HTML classification reporter shows the confusion matrix, normalized views, per-class metrics and averages. Click a matrix cell to filter contributing cases. Repeated attempts contribute separately. Execution errors do not become incorrect predictions: inspect them and assert the expected sample count.
