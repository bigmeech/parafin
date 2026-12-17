import { describe, it, afterEval, expect } from "@bigmeech/parafin";
import { classificationConfidence } from "@bigmeech/parafin/evals/classification-confidence";

const confidence = classificationConfidence({
  name: "Answerability probabilities",
  labels: ["decline", "answer"],
  positive: "answer",
  threshold: 0.5,
  bins: 5,
});
// Synthetic scores to demonstrate ranking errors and uncertainty.
const cases = [
  { id: "unsupported", expected: "decline", probability: 0.1 },
  { id: "overconfident", expected: "decline", probability: 0.4 },
  { id: "underconfident", expected: "answer", probability: 0.35 },
  { id: "supported", expected: "answer", probability: 0.8 },
] as const;

describe("Confidence benchmark", () => {
  it.each(cases)("$id", async (row, { evaluate }) => {
    await evaluate(confidence, row);
  });
  afterEval(({ report }) => {
    const summary = confidence.summarize(report);
    expect(summary.samples).toBe(cases.length);
    expect(summary.errors).toBe(0);
    // Example thresholds for this fixture, not clinical acceptance criteria.
    expect(summary.rocAuc).toBeGreaterThanOrEqual(0.75);
    expect(summary.brierScore).toBeLessThanOrEqual(0.2);
  });
});
