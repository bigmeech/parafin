import {
  retrievalSummaries,
  type RetrievalSummary,
} from "../evals/retrieval.js";
import type { EvaluatorReporter } from "./types.js";
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const pct = (value: number | null) =>
  value === null ? "N/A" : `${(value * 100).toFixed(1)}%`;
const list = (values: readonly string[]) =>
  values.length ? values.map(escape).join(", ") : "None";
export const retrievalReporter: EvaluatorReporter = {
  id: "retrieval",
  summarize: retrievalSummaries,
  console(data) {
    return (data as RetrievalSummary[])
      .map(
        (group) =>
          `${group.name} · ${group.completed} queries · ${group.errors} errors · ${group.emptyResults} empty rankings\n  MRR ${pct(group.mrr)} · MAP ${pct(group.map)}\n${group.atK.map((r) => `  @${r.k} Precision ${pct(r.precision)} · Recall ${pct(r.recall)} · Hit rate ${pct(r.hitRate)} · NDCG ${pct(r.ndcg)}`).join("\n")}`,
      )
      .join("\n");
  },
  html(data) {
    return (data as RetrievalSummary[])
      .map(
        (group) => `<section>
<h2>${escape(group.name)} · Retrieval</h2>
<p>${group.completed} queries · ${group.errors} evaluation errors · ${group.emptyResults} empty rankings</p>
<p><strong>MRR: ${pct(group.mrr)} · MAP: ${pct(group.map)}</strong> across the full supplied rankings. Each completed query has equal weight.</p>
<table><thead><tr><th>First K results</th><th>Precision</th><th>Recall</th><th>Hit rate</th><th>MRR@K</th><th>MAP@K</th><th>NDCG</th></tr></thead><tbody>${group.atK.map((r) => `<tr><th>${r.k}</th>${[r.precision, r.recall, r.hitRate, r.mrr, r.map, r.ndcg].map((v) => `<td>${pct(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>
<p>Recall by cutoff</p>${group.atK.map((r) => `<div style="display:flex;gap:12px;align-items:center;margin:8px 0"><span>Top ${r.k}</span><progress aria-label="Recall at ${r.k}" max="1" value="${r.recall ?? 0}" style="flex:1">${pct(r.recall)}</progress><span>${pct(r.recall)}</span></div>`).join("")}
<p>Relevance is supplied by the test author. Unknown IDs count as not relevant. Missing ranking positions count as misses for precision.</p>
${group.cases
  .map(
    (
      item,
    ) => `<details><summary>${escape(item.query)} · RR ${pct(item.metrics.reciprocalRank)} · AP ${pct(item.metrics.averagePrecision)}</summary>
<p>Test: ${escape(item.name)}</p><p>Known relevant IDs: ${list(item.relevantIds)}</p><p>Not retrieved anywhere: ${list(item.missedRelevantIds)}</p>
<table><thead><tr><th>Rank</th><th>Document ID</th><th>Relevant?</th></tr></thead><tbody>${item.retrievedIds.map((id, i) => `<tr style="background:${item.relevantIds.includes(id) ? "#e6f5eb" : "#fff3ec"}"><td>${i + 1}</td><td>${escape(id)}</td><td>${item.relevantIds.includes(id) ? "Yes" : "No"}</td></tr>`).join("")}</tbody></table>${item.retrievedIds.length ? "" : "<p>No search results returned.</p>"}
<table><thead><tr><th>K</th><th>Precision</th><th>Recall</th><th>Hit</th><th>RR@K</th><th>AP@K</th><th>NDCG</th><th>Relevant IDs missing from top K</th></tr></thead><tbody>${item.metrics.atK.map((r) => `<tr><th>${r.k}</th>${[r.precision, r.recall, r.hitRate, r.reciprocalRank, r.averagePrecision, r.ndcg].map((v) => `<td>${pct(v)}</td>`).join("")}<td>${list(item.relevantIds.filter((id) => !item.retrievedIds.slice(0, r.k).includes(id)))}</td></tr>`).join("")}</tbody></table></details>`,
  )
  .join("")}
</section>`,
      )
      .join("\n");
  },
};
