import { describe, it, afterEval, expect } from "@bigmeech/parafin";
import { classification } from "@bigmeech/parafin/evals/classification";

// Known synthetic outputs; replace predictions with your API or browser adapter.
const binary = classification({
  name: "Answerability",
  labels: ["answer", "abstain"],
  positive: "answer",
});
const rows = [
  { id: "supported-1", expected: "answer", predicted: "answer" },
  { id: "supported-2", expected: "answer", predicted: "answer" },
  { id: "missed-evidence", expected: "answer", predicted: "abstain" },
  { id: "unsupported-answer", expected: "abstain", predicted: "answer" },
  { id: "correct-refusal-1", expected: "abstain", predicted: "abstain" },
  { id: "correct-refusal-2", expected: "abstain", predicted: "abstain" },
] as const;
describe("Binary benchmark", () => {
  it.each(rows)("$id", async (row, { evaluate }) => {
    // Record each prediction. Apply a dataset-level threshold below rather than
    // requiring every individual prediction to be perfect.
    await evaluate(binary, row);
  });
  afterEval(({ report }) => {
    const summary = binary.summarize(report);
    expect(summary.samples).toBe(rows.length);
    expect(summary.binary!.precision).toBeGreaterThanOrEqual(0.6);
    expect(summary.binary!.recall).toBeGreaterThanOrEqual(0.6);
  });
});
const routing = classification({
  name: "Document routing",
  labels: ["protocol", "safety", "reference"],
});
describe("Multiclass benchmark", () => {
  it.each([
    { expected: "protocol", predicted: "protocol" },
    { expected: "safety", predicted: "safety" },
    { expected: "reference", predicted: "protocol" },
    { expected: "reference", predicted: "reference" },
  ] as const)("document $#", async (row, { evaluate }) => {
    await evaluate(routing, row);
  });
  afterEval(({ report }) => {
    expect(routing.summarize(report).macro.f1).toBeGreaterThanOrEqual(0.7);
  });
});
