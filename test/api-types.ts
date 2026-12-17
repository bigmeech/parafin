import { expect, defineEvaluator, type TestContext } from "@bigmeech/parafin";
const measure = defineEvaluator<{ duration: number }, number>({
  name: "duration",
  evaluate: (input) => ({ value: input.duration }),
});
async function typeCheck(context: TestContext) {
  const result = await context.evaluate(measure, { duration: 20 });
  const duration: number = result.value;
  expect(duration).not.toBe(0);
  // @ts-expect-error Negation preserves the matcher interface.
  expect(duration).not.missingMatcher();
  // @ts-expect-error Evaluator inputs are checked.
  await context.evaluate(measure, { duration: "twenty" });
  // @ts-expect-error Evaluator output type is preserved.
  const text: string = result.value;
  void text;
}
void typeCheck;

import { classification } from "@bigmeech/parafin/evals/classification";
const classifier = classification({
  labels: ["answer", "abstain"],
  positive: "answer",
});
classifier.evaluate(
  { expected: "answer", predicted: "abstain" },
  { signal: new AbortController().signal },
);
classifier.evaluate(
  // @ts-expect-error Classification labels are inferred without a widening cast.
  { expected: "unknown", predicted: "answer" },
  { signal: new AbortController().signal },
);
// @ts-expect-error Positive label must be in the label union.
classification({ labels: ["answer", "abstain"] as const, positive: "unknown" });

import {
  faithfulness,
  type FaithfulnessClaim,
} from "@bigmeech/parafin/evals/faithfulness";
const grounding = faithfulness({
  judge: async ({ answer }) => ({
    claims: [
      {
        text: answer,
        verdict: "unsupported",
        explanation: "No evidence",
        sourceIds: [],
      },
    ],
  }),
});
async function checkFaithfulness(context: TestContext) {
  const result = await context.evaluate(grounding, {
    answer: "Hello",
    sources: [],
  });
  const score: number = result.value;
  const claims: FaithfulnessClaim[] | undefined = result.faithfulness?.claims;
  void score;
  void claims;
  // @ts-expect-error Faithfulness requires an answer string.
  await context.evaluate(grounding, { answer: 1, sources: [] });
}
void checkFaithfulness;

import {
  retrieval,
  type RetrievalMetrics,
} from "@bigmeech/parafin/evals/retrieval";
const search = retrieval({ k: [1, 5] });
async function checkRetrieval(context: TestContext) {
  const result = await context.evaluate(search, {
    query: "Question",
    retrievedIds: ["a"],
    relevantIds: ["a"],
  });
  const metrics: RetrievalMetrics = result.value;
  expect(metrics.atK[0]!.recall).toBe(1);
  // @ts-expect-error Query text is required.
  await context.evaluate(search, { retrievedIds: [], relevantIds: ["a"] });
  // @ts-expect-error The strategy returns structured metrics, not one score.
  const score: number = result.value;
  void score;
}
void checkRetrieval;
// @ts-expect-error Cutoffs are a list, not a scalar.
retrieval({ k: 5 });

import {
  classificationConfidence,
  type ConfidenceSummary,
} from "../src/evals/classification-confidence.js";
const confidenceEvaluator = classificationConfidence({
  labels: ["yes", "no"],
  positive: "yes",
});
const confidenceResult = await confidenceEvaluator.evaluate(
  { expected: "yes", probability: 0.8 },
  { signal: new AbortController().signal },
);
const confidenceLabel: "yes" | "no" = confidenceResult.value.predicted;
const confidenceSummary: ConfidenceSummary = confidenceEvaluator.summarize({
  version: 1,
  startedAt: "",
  durationMs: 0,
  errors: [],
  cases: [],
});
void confidenceLabel;
void confidenceSummary;
// @ts-expect-error Positive category must belong to the supplied labels.
classificationConfidence({ labels: ["yes", "no"], positive: "unknown" });
confidenceEvaluator.evaluate(
  // @ts-expect-error Probability must be numeric.
  { expected: "yes", probability: "0.8" },
  { signal: new AbortController().signal },
);
confidenceEvaluator.evaluate(
  // @ts-expect-error Expected category must belong to the supplied labels.
  { expected: "unknown", probability: 0.8 },
  { signal: new AbortController().signal },
);
