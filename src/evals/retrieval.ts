import type { EvaluationResult, Evaluator, RunReport } from "../types.js";

export interface RetrievalInput {
  query: string;
  retrievedIds: readonly string[];
  relevantIds: readonly string[];
}
export interface RetrievalOptions {
  name?: string;
  k?: readonly number[];
}
export interface RetrievalAtK {
  k: number;
  precision: number;
  recall: number;
  hitRate: number;
  reciprocalRank: number;
  averagePrecision: number;
  ndcg: number;
}
export interface RetrievalMetrics {
  reciprocalRank: number;
  averagePrecision: number;
  atK: RetrievalAtK[];
}
export interface RetrievalDetails extends RetrievalInput {
  k: number[];
}
export interface RetrievalAverage {
  k: number;
  precision: number | null;
  recall: number | null;
  hitRate: number | null;
  mrr: number | null;
  map: number | null;
  ndcg: number | null;
}
export interface RetrievalSummary {
  name: string;
  k: number[];
  completed: number;
  errors: number;
  emptyResults: number;
  mrr: number | null;
  map: number | null;
  atK: RetrievalAverage[];
  cases: {
    caseId: string;
    name: string;
    query: string;
    retrievedIds: string[];
    relevantIds: string[];
    missedRelevantIds: string[];
    metrics: RetrievalMetrics;
  }[];
}
export interface RetrievalEvaluator extends Evaluator<
  RetrievalInput,
  RetrievalMetrics
> {
  summarize(report: RunReport): RetrievalSummary;
}
const nonempty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
function cutoffs(input: readonly number[]): number[] {
  if (
    !Array.isArray(input) ||
    !input.length ||
    Array.from(input).some((k) => !Number.isSafeInteger(k) || k < 1) ||
    new Set(input).size !== input.length
  )
    throw new Error("k must contain unique positive safe integers");
  return [...input].sort((a, b) => a - b);
}
function ids(input: readonly string[], label: string): string[] {
  if (!Array.isArray(input) || Array.from(input).some((id) => !nonempty(id)))
    throw new Error(`${label} must be an array of nonempty IDs`);
  return [...input];
}
function details(
  input: RetrievalInput,
  k: readonly number[],
): RetrievalDetails {
  if (!nonempty(input.query)) throw new Error("Query must be nonempty");
  const retrievedIds = ids(input.retrievedIds, "retrievedIds");
  const relevantIds = [...new Set(ids(input.relevantIds, "relevantIds"))];
  if (!relevantIds.length)
    throw new Error("At least one relevant reference ID is required");
  if (new Set(retrievedIds).size !== retrievedIds.length)
    throw new Error("Retrieved IDs must be unique");
  return { query: input.query, retrievedIds, relevantIds, k: cutoffs(k) };
}
/** Binary relevance. AP always divides by all known relevant items, including misses. */
function measure(data: RetrievalDetails): RetrievalMetrics {
  const relevant = new Set(data.relevantIds);
  const at = (k: number): RetrievalAtK => {
    let hits = 0,
      reciprocalRank = 0,
      precisionSum = 0,
      dcg = 0,
      ideal = 0;
    for (let i = 0; i < Math.min(k, data.retrievedIds.length); i++) {
      if (!relevant.has(data.retrievedIds[i]!)) continue;
      hits++;
      if (!reciprocalRank) reciprocalRank = 1 / (i + 1);
      precisionSum += hits / (i + 1);
      dcg += 1 / Math.log2(i + 2);
    }
    for (let i = 0; i < Math.min(k, relevant.size); i++)
      ideal += 1 / Math.log2(i + 2);
    return {
      k,
      precision: hits / k,
      recall: hits / relevant.size,
      hitRate: hits ? 1 : 0,
      reciprocalRank,
      averagePrecision: precisionSum / relevant.size,
      ndcg: dcg / ideal,
    };
  };
  // A cutoff of one still yields zero for an empty ranking, without dividing by zero.
  const full = at(Math.max(1, data.retrievedIds.length));
  return {
    reciprocalRank: full.reciprocalRank,
    averagePrecision: full.averagePrecision,
    atK: data.k.map(at),
  };
}
const empty = (name: string, k: number[]): RetrievalSummary => ({
  name,
  k,
  completed: 0,
  errors: 0,
  emptyResults: 0,
  mrr: null,
  map: null,
  atK: [],
  cases: [],
});

/** Names identify experiments. Reject conflicting cutoffs rather than mix configurations. */
export function retrievalSummaries(
  report: RunReport,
  definitions: readonly { name: string; k: readonly number[] }[] = [],
): RetrievalSummary[] {
  const groups = new Map<string, RetrievalSummary>();
  const groupFor = (name: string, k: number[]) => {
    let group = groups.get(name);
    if (!group) {
      group = empty(name, k);
      groups.set(name, group);
    }
    if (k.length) {
      if (group.k.length && JSON.stringify(group.k) !== JSON.stringify(k))
        throw new Error(
          `Conflicting retrieval cutoffs for ${name}; use distinct evaluator names`,
        );
      group.k = k;
    }
    return group;
  };
  for (const definition of definitions)
    groupFor(definition.name, cutoffs(definition.k));
  for (const item of report.cases) {
    for (const record of item.evaluations) {
      if (record.reporter !== "retrieval") continue;
      if (record.status === "error") {
        groupFor(record.name, []).errors++;
        continue;
      }
      const saved = record.result?.retrieval;
      if (!saved)
        throw new Error("Missing retrieval details in completed record");
      const data = details(saved, saved.k);
      const group = groupFor(record.name, data.k);
      const metrics = measure(data);
      group.completed++;
      if (!data.retrievedIds.length) group.emptyResults++;
      group.cases.push({
        caseId: item.id,
        name: item.name,
        query: data.query,
        retrievedIds: [...data.retrievedIds],
        relevantIds: [...data.relevantIds],
        missedRelevantIds: data.relevantIds.filter(
          (id) => !data.retrievedIds.includes(id),
        ),
        metrics,
      });
    }
  }
  return [...groups.values()].map((group) => {
    const mean = (values: number[]) =>
      values.length
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : null;
    return {
      ...group,
      mrr: mean(group.cases.map((item) => item.metrics.reciprocalRank)),
      map: mean(group.cases.map((item) => item.metrics.averagePrecision)),
      atK: group.k.map((k, index) => {
        const rows = group.cases.map((item) => item.metrics.atK[index]!);
        return {
          k,
          precision: mean(rows.map((r) => r.precision)),
          recall: mean(rows.map((r) => r.recall)),
          hitRate: mean(rows.map((r) => r.hitRate)),
          mrr: mean(rows.map((r) => r.reciprocalRank)),
          map: mean(rows.map((r) => r.averagePrecision)),
          ndcg: mean(rows.map((r) => r.ndcg)),
        };
      }),
    };
  });
}

export function retrieval(options: RetrievalOptions = {}): RetrievalEvaluator {
  const name = options.name ?? "retrieval";
  if (!nonempty(name)) throw new Error("Evaluator name must be nonempty");
  const k = cutoffs(options.k ?? [1, 3, 5, 10]);
  return {
    name,
    reporter: "retrieval",
    evaluate(input, { signal }): EvaluationResult<RetrievalMetrics> {
      signal.throwIfAborted();
      const data = details(input, k);
      const value = measure(data);
      return {
        value,
        explanation: `${data.retrievedIds.length} retrieved results; ${data.relevantIds.length} known relevant items`,
        retrieval: data,
      };
    },
    summarize(report) {
      return retrievalSummaries(report, [{ name, k }]).find(
        (summary) => summary.name === name,
      )!;
    },
  };
}
