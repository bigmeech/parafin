import { afterEval, describe, expect, it } from "@bigmeech/parafin";
import { retrieval } from "@bigmeech/parafin/evals/retrieval";

const search = retrieval({ name: "Handbook search", k: [1, 3, 5] });
// Fixed rankings demonstrate the metrics. Replace retrievedIds with your search API output.
const queries = [
  {
    query: "When are we open and who can I contact?",
    retrievedIds: ["general", "hours", "contact"],
    relevantIds: ["hours", "contact"],
  },
  {
    query: "Where is the leave policy?",
    retrievedIds: ["leave-policy"],
    relevantIds: ["leave-policy"],
  },
  {
    query: "How do I request equipment?",
    retrievedIds: [],
    relevantIds: ["equipment-procedure"],
  },
];
describe("Handbook retrieval", () => {
  it.each(queries)("$query", async (row, { evaluate }) => {
    await evaluate(search, row);
  });
  afterEval(({ report }) => {
    const summary = search.summarize(report);
    expect(summary.completed).toBe(queries.length);
    expect(summary.errors).toBe(0);
    // Illustrative dataset rule: mean recall in the first three results is at least 60%.
    expect(
      summary.atK.find((row) => row.k === 3)!.recall,
    ).toBeGreaterThanOrEqual(0.6);
  });
});
