# Checking categories (classification)

[Documentation index](README.md)

**Classification** means choosing a category. A spam filter chooses “spam” or “not spam”. A document sorter might choose “invoice”, “letter”, or “receipt”.

Parafin's classification evaluator checks whether your application's choice matches the correct category you supplied. It does not make the choice itself.

## The two values you provide

- `expected`: the correct category, decided before running the test.
- `predicted`: the category your application actually chose.

A **label** is just the text used to name a category. Two possible categories is called **binary classification**. Three or more is called **multiclass classification**. Parafin currently expects exactly one chosen category per item.

## Example: answer or say “I don't know”

Suppose an assistant should answer when the documents contain enough information. Otherwise, it should decline to answer. We use `answer` and `abstain` as the category names; `abstain` means declining to answer.

Save this as `evals/answerability.eval.ts`:

```ts
import { describe, it, afterEval, expect } from "@bigmeech/parafin";
import { classification } from "@bigmeech/parafin/evals/classification";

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
    // 0.75 means at least 75% of category choices must be correct.
  });
});
```

This is a learning example with fixed answers. In your real test, replace `row.predicted` with your application's choice. Keep the expected category independent of the application's answer.

`it.each` runs one test per item. Each `evaluate` records whether the choice was right. `afterEval` checks the whole set: all four results must be present, and at least 75% must be correct. These are example rules, not recommended requirements for your application.

There is no `expect` inside each test here. That is deliberate: we allow some wrong choices as long as the whole set meets our rule. If every choice must be correct, save the result of `evaluate` and assert `expect(result.value).toBe(true)` inside each test.

## Read the table of results

A **confusion matrix** is a table that counts correct and wrong category choices. Rows show the correct category. Columns show what the application chose.

For our four examples:

| Correct category / application's choice | answer | abstain |
| --------------------------------------- | -----: | ------: |
| answer                                  |      2 |       1 |
| abstain                                 |      0 |       1 |

Read it one cell at a time:

- Top left: twice, the assistant should have answered and did answer.
- Top right: once, it should have answered but declined.
- Bottom left: it never answered when it should have declined.
- Bottom right: once, it correctly declined.

The diagonal cells are correct choices. Here, 3 of the 4 choices were correct. That is **accuracy**: `3 / 4 = 0.75`, or 75%.

## Why accuracy is not always enough

Suppose only 1 of 100 emails is spam. A filter that always says “not spam” is 99% accurate, but misses every spam email.

That is why reports include other scores. They help show which kinds of mistakes the system makes.

### The category you want to focus on

In the example, `positive: "answer"` tells Parafin to calculate extra scores for the `answer` category. **Positive** means “the category we are focusing on”, not “a good outcome”. In a spam test, you might choose `spam` as positive.

This option is available only when there are two categories. Omit it for three or more categories, or if you only need the general results.

### Precision: when it says yes, is it right?

For `answer`, precision asks: “Of the times the assistant chose to answer, how many times should it have answered?”

It answered twice, correctly both times. Precision is `2 / 2 = 1`, or 100%.

### Recall: did it find all the yes cases?

Recall asks: “Of the times it should have answered, how many did it actually answer?”

It should have answered three times, but answered twice. Recall is `2 / 3`, or about 66.7%.

### F1: one score combining precision and recall

F1 combines those two scores. It is high when both are high. In this example, it is `0.8`, or 80%. Parafin calculates it automatically.

### The four count abbreviations

| Report name           | Meaning for this example         | Count |
| --------------------- | -------------------------------- | ----: |
| True positive (`TP`)  | Should answer, did answer        |     2 |
| False positive (`FP`) | Should decline, answered instead |     0 |
| False negative (`FN`) | Should answer, declined instead  |     1 |
| True negative (`TN`)  | Should decline, did decline      |     1 |

## More report fields, when you need them

| Field                     | Plain meaning                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| `samples`                 | Number of recorded category checks                                                           |
| `perClass`                | A separate set of scores for each category                                                   |
| `support`                 | How many examples actually belong to that category                                           |
| `macro`                   | Average the category scores, giving each category equal weight                               |
| `weighted`                | Average the category scores, giving more weight to categories with more examples             |
| `micro`                   | Combine counts across categories before calculating scores; here these scores equal accuracy |
| `balancedAccuracy`        | Average recall across categories that have examples, giving each category equal weight       |
| `specificity`             | Of the cases outside the focus category, how many were correctly left out?                   |
| `falsePositiveRate`       | Of the cases outside the focus category, how many were wrongly put in it?                    |
| `falseNegativeRate`       | Of the cases in the focus category, how many were missed?                                    |
| `negativePredictiveValue` | When the system chose the other category, how often was it right?                            |

A value of `null` means there was not enough applicable data to calculate the score. For example, if the system never chooses `answer`, its precision for `answer` has no denominator. It does not mean zero or 100%. Parafin excludes undefined scores from averages. Numeric assertions reject `null`, so an unavailable score cannot silently pass a minimum-score check.

## Reading the HTML report

The report shows the table, scores, and the cases behind them. Click a cell to inspect those cases. Percentage views show proportions instead of counts.

Repeated test runs count as separate observations. An execution error is not a wrong category: inspect errors and check `samples` so missing answers do not go unnoticed.

Keep different experiments under different evaluator names. Results are grouped by name, label order, and the chosen positive label. With no matching observations, `summarize` returns zero counts and `null` scores.

## Optional: the formulas

These formulas can help when comparing calculations with another tool.

- Accuracy: correct choices / all choices.
- Precision: TP / (TP + FP).
- Recall: TP / (TP + FN).
- F1: 2TP / (2TP + FP + FN).
- Specificity: TN / (TN + FP).
- False-positive rate: FP / (FP + TN).
- False-negative rate: FN / (FN + TP).
- Negative predictive value: TN / (TN + FN).

Zero denominators produce `null`. Macro averages skip undefined scores. Weighted averages use each category's support and recalculate the total weight using only categories with a defined score.

See the [API reference](api-reference.md#classification-and-metrics) for exact return fields.

## When your classifier returns probabilities

Use [classification confidence](classification-confidence.md) for binary probability quality, calibration, ROC and precision–recall curves, and threshold comparisons. The single-label evaluator above continues to accept category predictions directly.
