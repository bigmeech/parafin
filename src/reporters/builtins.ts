import { classificationConfidenceReporter } from "./classification-confidence.js";
export { classificationConfidenceReporter } from "./classification-confidence.js";
import { retrievalReporter } from "./retrieval.js";
export { retrievalReporter } from "./retrieval.js";
import { faithfulnessReporter } from "./faithfulness.js";
export { faithfulnessReporter } from "./faithfulness.js";
import type { EvaluatorReporter } from "./types.js";
import { classificationReporter } from "./classification.js";

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
interface Summary {
  name: string;
  completed: number;
  errors: number;
  mean: number | null;
  outcomes: Record<string, number>;
}

/** Each built-in has its own stable identity, even when sharing presentation. */
export function valueReporter(id: string): EvaluatorReporter {
  return {
    id,
    summarize(report) {
      const groups = new Map<string, { summary: Summary; scores: number[] }>();
      for (const entry of report.cases.flatMap((item) => item.evaluations)) {
        if (entry.reporter !== id) continue;
        let group = groups.get(entry.name);
        if (!group) {
          group = {
            summary: {
              name: entry.name,
              completed: 0,
              errors: 0,
              mean: null,
              outcomes: Object.create(null),
            },
            scores: [],
          };
          groups.set(entry.name, group);
        }
        if (entry.status === "error") {
          group.summary.errors++;
          continue;
        }
        group.summary.completed++;
        const value = entry.result?.value;
        if (typeof value === "number" && Number.isFinite(value))
          group.scores.push(value);
        else {
          const key = String(value);
          group.summary.outcomes[key] = (group.summary.outcomes[key] ?? 0) + 1;
        }
      }
      return [...groups.values()].map(({ summary, scores }) => ({
        ...summary,
        mean: scores.length
          ? scores.reduce((a, b) => a + b, 0) / scores.length
          : null,
      }));
    },
    console(data) {
      return (data as Summary[])
        .map(
          (item) =>
            `${item.name} · ${item.completed} observations · ${item.errors} errors\n  ${
              item.mean === null
                ? Object.entries(item.outcomes)
                    .map(([label, count]) => `${label}: ${count}`)
                    .join("  ·  ")
                : `Mean score ${item.mean.toFixed(4)}`
            }`,
        )
        .join("\n");
    },
    html(data) {
      return (data as Summary[])
        .map(
          (item) =>
            `<section><h2>${escape(item.name)}</h2><p>${item.completed} completed · ${item.errors} evaluation errors</p><p>Mean score: ${item.mean === null ? "N/A" : item.mean.toFixed(4)}</p><table><tr><th>Outcome</th><th>Count</th></tr>${Object.entries(
              item.outcomes,
            )
              .map(
                ([label, count]) =>
                  `<tr><td>${escape(label)}</td><td>${count}</td></tr>`,
              )
              .join("")}</table></section>`,
        )
        .join("\n");
    },
  };
}
export const exactMatchReporter = valueReporter("exact-match");
export const containsFactsReporter = valueReporter("contains-facts");
export const precisionAtKReporter = valueReporter("precision");
export const recallAtKReporter = valueReporter("recall");
export const reciprocalRankReporter = valueReporter("reciprocal-rank");
export const ndcgReporter = valueReporter("ndcg");
export const schemaReporter = valueReporter("schema");
export const citationValidityReporter = valueReporter("citation-validity");
export const rubricReporter = valueReporter("rubric");
export const pairwiseReporter = valueReporter("pairwise");
export const defaultEvaluatorReporters: readonly EvaluatorReporter[] = [
  classificationReporter,
  classificationConfidenceReporter,
  retrievalReporter,
  faithfulnessReporter,
  exactMatchReporter,
  containsFactsReporter,
  precisionAtKReporter,
  recallAtKReporter,
  reciprocalRankReporter,
  ndcgReporter,
  schemaReporter,
  citationValidityReporter,
  rubricReporter,
  pairwiseReporter,
];
