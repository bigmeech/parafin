import { describe, it, expect } from "@bigmeech/parafin";
import {
  classification,
  recallAtK,
  exactMatch,
  rubric,
} from "@bigmeech/parafin/evals";

const decision = classification({
  labels: ["answer", "abstain"] as const,
  positive: "answer",
  name: "Answerability",
});
// Deliberately include one error of each kind to demonstrate all matrix cells.
// These are labelled synthetic observations, not a live-model benchmark.
const cases = [
  { id: "supported-answer", expected: "answer", predicted: "answer" },
  { id: "correct-abstention", expected: "abstain", predicted: "abstain" },
  { id: "unsupported-answer", expected: "abstain", predicted: "answer" },
  { id: "unnecessary-refusal", expected: "answer", predicted: "abstain" },
] as const;

describe("Synthetic evidence assistant", () => {
  it.each(cases)("$id", async (row, { evaluate }) => {
    const result = await evaluate(decision, row);
    expect(result.value).toBe(true);
  });
  it("retrieves supporting sources", async ({ evaluate }) => {
    const result = await evaluate(recallAtK({ k: 3 }), {
      retrievedIds: ["routine-audit", "scope", "closure"],
      relevantIds: ["routine-audit", "closure"],
    });
    expect(result.value).toBe(1);
  });
  it("extracts the exact interval", async ({ evaluate }) => {
    const result = await evaluate(exactMatch<number>(), {
      expected: 23,
      actual: 23,
    });
    expect(result.value).toBe(true);
  });
  it("accepts a provider-neutral judge", async ({ evaluate }) => {
    const evaluator = rubric<string>({
      name: "Mock rubric (not a real model)",
      judge: async () => ({
        value: 0.95,
        explanation: "Synthetic score for report demonstration.",
      }),
    });
    const result = await evaluate(evaluator, "Audited every 23 days.");
    expect(result.value).toBeGreaterThanOrEqual(0.9);
  });
  it.todo("add a clinician-reviewed dataset");
});
