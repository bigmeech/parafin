import { isDeepStrictEqual } from "node:util";
import type { Evaluator, EvaluationResult } from "../types.js";
export function exactMatch<T>(): Evaluator<
  { expected: T; actual: T },
  boolean
> {
  return {
    name: "exact-match",
    reporter: "exact-match",
    evaluate: ({ expected, actual }) => ({
      value: isDeepStrictEqual(actual, expected),
    }),
  };
}
export function containsFacts(): Evaluator<
  { answer: string; facts: readonly string[] },
  number
> {
  return {
    name: "contains-facts",
    reporter: "contains-facts",
    evaluate: ({ answer, facts }) => {
      if (!facts.length)
        throw new Error("At least one reference fact is required");
      const missing = facts.filter((fact) => !answer.includes(fact));
      return {
        value: 1 - missing.length / facts.length,
        explanation: missing.length
          ? `Missing: ${missing.join(", ")}`
          : "All literal facts found",
      };
    },
  };
}
export { classification } from "./classification.js";
export type {
  ClassificationEvaluator,
  ClassificationInput,
  ClassificationOptions,
} from "./classification.js";
interface RankedIdsInput {
  retrievedIds: readonly string[];
  relevantIds: readonly string[];
}
function retrievalMetric(
  name: string,
  k: number,
  score: (hits: boolean[], relevant: number) => number,
): Evaluator<RankedIdsInput, number> {
  if (!Number.isSafeInteger(k) || k < 1)
    throw new Error("k must be a positive integer");
  return {
    name: `${name}@${k}`,
    reporter: name,
    evaluate: ({ retrievedIds, relevantIds }) => {
      const relevant = new Set(relevantIds);
      if (!relevant.size)
        throw new Error("Relevant reference IDs are required");
      if (new Set(retrievedIds).size !== retrievedIds.length)
        throw new Error("Retrieved IDs must be unique");
      const hits = Array.from(
        { length: k },
        (_, i) => i < retrievedIds.length && relevant.has(retrievedIds[i]!),
      );
      return { value: score(hits, relevant.size) };
    },
  };
}
export const precisionAtK = ({ k }: { k: number }) =>
  retrievalMetric("precision", k, (hits) => hits.filter(Boolean).length / k);
export const recallAtK = ({ k }: { k: number }) =>
  retrievalMetric(
    "recall",
    k,
    (hits, total) => hits.filter(Boolean).length / total,
  );
export const reciprocalRank = ({ k }: { k: number }) =>
  retrievalMetric("reciprocal-rank", k, (hits) => {
    const index = hits.indexOf(true);
    return index < 0 ? 0 : 1 / (index + 1);
  });
export const ndcg = ({ k }: { k: number }) =>
  retrievalMetric("ndcg", k, (hits, total) => {
    const dcg = hits.reduce(
      (sum, hit, i) => sum + (hit ? 1 / Math.log2(i + 2) : 0),
      0,
    );
    const ideal = Array.from(
      { length: Math.min(k, total) },
      (_, i) => 1 / Math.log2(i + 2),
    ).reduce((a, b) => a + b, 0);
    return dcg / ideal;
  });
export function schema<T>(
  validate: (value: unknown) => value is T,
): Evaluator<unknown, boolean> {
  return {
    name: "schema",
    reporter: "schema",
    evaluate: (input) => ({ value: validate(input) }),
  };
}
export function citationValidity(): Evaluator<
  {
    citations: readonly { sourceId: string }[];
    allowedSourceIds: readonly string[];
  },
  boolean
> {
  return {
    name: "citation-validity",
    reporter: "citation-validity",
    evaluate: ({ citations, allowedSourceIds }) => ({
      value: citations.every((c) => allowedSourceIds.includes(c.sourceId)),
    }),
  };
}
export function rubric<I>(options: {
  name: string;
  judge: (
    input: I,
    context: { signal: AbortSignal },
  ) => Promise<EvaluationResult<number>>;
}): Evaluator<I, number> {
  return {
    name: options.name,
    reporter: "rubric",
    async evaluate(input, context) {
      const result = await options.judge(input, context);
      if (
        !Number.isFinite(result.value) ||
        result.value < 0 ||
        result.value > 1
      )
        throw new Error("Judge score must be a finite number from 0 to 1");
      return result;
    },
  };
}
export function pairwise<I>(options: {
  name: string;
  judge: (
    input: I,
    context: { signal: AbortSignal },
  ) => Promise<EvaluationResult<"a" | "b" | "tie">>;
}): Evaluator<I, "a" | "b" | "tie"> {
  return {
    name: options.name,
    reporter: "pairwise",
    async evaluate(input, context) {
      const result = await options.judge(input, context);
      if (!["a", "b", "tie"].includes(result.value))
        throw new Error("Expected a, b, or tie");
      return result;
    },
  };
}

export { faithfulness, faithfulnessSummaries } from "./faithfulness.js";
export type {
  FaithfulnessInput,
  FaithfulnessClaim,
  FaithfulnessDetails,
  FaithfulnessOptions,
  FaithfulnessSummary,
  FaithfulnessEvaluator,
} from "./faithfulness.js";

export { retrieval, retrievalSummaries } from "./retrieval.js";
export type {
  RetrievalInput,
  RetrievalOptions,
  RetrievalAtK,
  RetrievalMetrics,
  RetrievalDetails,
  RetrievalAverage,
  RetrievalSummary,
  RetrievalEvaluator,
} from "./retrieval.js";

export * from "./classification-confidence.js";
