import type { EvaluationResult, Evaluator, RunReport } from "../types.js";

export interface FaithfulnessInput {
  answer: string;
  sources: readonly { id: string; text: string }[];
}
export interface FaithfulnessClaim {
  text: string;
  verdict: "supported" | "unsupported" | "contradicted";
  explanation: string;
  sourceIds: readonly string[];
}
export interface FaithfulnessDetails {
  claims: FaithfulnessClaim[];
}
export interface FaithfulnessOptions {
  name?: string;
  judge: (
    input: FaithfulnessInput,
    context: { signal: AbortSignal },
  ) => Promise<{ claims: readonly FaithfulnessClaim[] }>;
}
export interface FaithfulnessSummary {
  name: string;
  completed: number;
  errors: number;
  claims: number;
  supported: number;
  unsupported: number;
  contradicted: number;
  mean: number | null;
  claimSupport: number | null;
  cases: {
    caseId: string;
    name: string;
    score: number;
    claims: FaithfulnessClaim[];
  }[];
}
export interface FaithfulnessEvaluator extends Evaluator<
  FaithfulnessInput,
  number
> {
  summarize(report: RunReport): FaithfulnessSummary;
}
const nonempty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const emptySummary = (name: string): FaithfulnessSummary => ({
  name,
  completed: 0,
  errors: 0,
  claims: 0,
  supported: 0,
  unsupported: 0,
  contradicted: 0,
  mean: null,
  claimSupport: null,
  cases: [],
});

/** Averages answers equally; claimSupport separately weights by claim count. */
export function faithfulnessSummaries(
  report: RunReport,
): FaithfulnessSummary[] {
  const groups = new Map<string, FaithfulnessSummary>();
  for (const item of report.cases) {
    for (const record of item.evaluations) {
      if (record.reporter !== "faithfulness") continue;
      let group = groups.get(record.name);
      if (!group) {
        group = emptySummary(record.name);
        groups.set(record.name, group);
      }
      if (record.status === "error") {
        group.errors++;
        continue;
      }
      const claims = record.result?.faithfulness?.claims;
      if (!claims?.length)
        throw new Error("Missing faithfulness claims in completed record");
      const copied = structuredClone(claims);
      const supported = copied.filter((c) => c.verdict === "supported").length;
      group.completed++;
      group.claims += copied.length;
      group.supported += supported;
      group.unsupported += copied.filter(
        (c) => c.verdict === "unsupported",
      ).length;
      group.contradicted += copied.filter(
        (c) => c.verdict === "contradicted",
      ).length;
      group.cases.push({
        caseId: item.id,
        name: item.name,
        score: supported / copied.length,
        claims: copied,
      });
    }
  }
  return [...groups.values()].map((group) => ({
    ...group,
    mean: group.completed
      ? group.cases.reduce((sum, item) => sum + item.score, 0) / group.completed
      : null,
    claimSupport: group.claims ? group.supported / group.claims : null,
  }));
}

/** Checks the judge's structure and references; semantic judgement belongs to the judge. */
export function faithfulness(
  options: FaithfulnessOptions,
): FaithfulnessEvaluator {
  const name = options.name ?? "faithfulness";
  const judge = options.judge;
  if (!nonempty(name)) throw new Error("Evaluator name must be nonempty");
  if (typeof judge !== "function")
    throw new Error("A faithfulness judge is required");
  return {
    name,
    reporter: "faithfulness",
    async evaluate(input, { signal }): Promise<EvaluationResult<number>> {
      signal.throwIfAborted();
      if (!nonempty(input.answer)) throw new Error("Answer must be nonempty");
      if (!Array.isArray(input.sources))
        throw new Error("Sources must be an array");
      const sources = input.sources.map((source) => {
        if (!source || !nonempty(source.id) || !nonempty(source.text))
          throw new Error("Sources require nonempty id and text");
        return { id: source.id, text: source.text };
      });
      const ids = new Set(sources.map((source) => source.id));
      if (ids.size !== sources.length)
        throw new Error("Source IDs must be unique");
      const result = await judge({ answer: input.answer, sources }, { signal });
      signal.throwIfAborted();
      if (!result || !Array.isArray(result.claims) || !result.claims.length)
        throw new Error("Judge must return at least one claim");
      const claims: FaithfulnessClaim[] = result.claims.map((claim) => {
        if (!claim || !nonempty(claim.text) || !nonempty(claim.explanation))
          throw new Error("Claims require nonempty text and explanation");
        if (
          !["supported", "unsupported", "contradicted"].includes(claim.verdict)
        )
          throw new Error("Invalid claim verdict");
        if (
          !Array.isArray(claim.sourceIds) ||
          claim.sourceIds.some((id: string) => !ids.has(id)) ||
          new Set(claim.sourceIds).size !== claim.sourceIds.length
        )
          throw new Error(
            "Claim source IDs must be unique and belong to the supplied sources",
          );
        if (claim.verdict !== "unsupported" && !claim.sourceIds.length)
          throw new Error(
            "Supported and contradicted claims require source IDs",
          );
        return {
          text: claim.text,
          verdict: claim.verdict,
          explanation: claim.explanation,
          sourceIds: [...claim.sourceIds],
        };
      });
      const supported = claims.filter(
        (claim) => claim.verdict === "supported",
      ).length;
      return {
        value: supported / claims.length,
        explanation: `${supported} of ${claims.length} claims supported by the supplied sources`,
        measurements: {
          claims: claims.length,
          supported,
          unsupported: claims.filter((c) => c.verdict === "unsupported").length,
          contradicted: claims.filter((c) => c.verdict === "contradicted")
            .length,
        },
        faithfulness: { claims },
      };
    },
    summarize(report) {
      return (
        faithfulnessSummaries(report).find(
          (summary) => summary.name === name,
        ) ?? emptySummary(name)
      );
    },
  };
}
