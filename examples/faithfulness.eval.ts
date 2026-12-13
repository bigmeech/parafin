import { describe, it, afterEval, expect } from "@bigmeech/parafin";
import {
  faithfulness,
  type FaithfulnessClaim,
} from "@bigmeech/parafin/evals/faithfulness";

// Fixed judge responses demonstrate the evaluator without making model calls.
const fixtures: {
  answer: string;
  claim: FaithfulnessClaim;
  expected: number;
}[] = [
  {
    answer: "The office opens at 09:00.",
    expected: 1,
    claim: {
      text: "The office opens at 09:00.",
      verdict: "supported",
      explanation: "The handbook states this opening time.",
      sourceIds: ["handbook"],
    },
  },
  {
    answer: "Lunch is free.",
    expected: 0,
    claim: {
      text: "Lunch is free.",
      verdict: "unsupported",
      explanation: "The handbook says nothing about lunch.",
      sourceIds: [],
    },
  },
  {
    answer: "The office opens at 10:00.",
    expected: 0,
    claim: {
      text: "The office opens at 10:00.",
      verdict: "contradicted",
      explanation: "The handbook says 09:00, not 10:00.",
      sourceIds: ["handbook"],
    },
  },
];
const check = faithfulness({
  name: "Handbook support",
  judge: async ({ answer }) => {
    const fixture = fixtures.find((item) => item.answer === answer);
    if (!fixture) throw new Error("No demo judgement for this answer");
    return { claims: [fixture.claim] };
  },
});
describe("Faithfulness demo", () => {
  it.each(fixtures)("$answer", async (row, { evaluate }) => {
    const result = await evaluate(check, {
      answer: row.answer,
      sources: [{ id: "handbook", text: "The office opens at 09:00." }],
    });
    // This tests the evaluator's score, not an application's acceptance rule.
    expect(result.value).toBe(row.expected);
  });
  afterEval(({ report }) => {
    const summary = check.summarize(report);
    expect(summary.completed).toBe(3);
    expect(summary.supported).toBe(1);
    expect(summary.unsupported).toBe(1);
    expect(summary.contradicted).toBe(1);
  });
});
