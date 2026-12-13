import {
  faithfulnessSummaries,
  type FaithfulnessSummary,
} from "../evals/faithfulness.js";
import type { EvaluatorReporter } from "./types.js";
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const percent = (value: number | null) =>
  value === null ? "N/A" : `${(value * 100).toFixed(1)}%`;
export const faithfulnessReporter: EvaluatorReporter = {
  id: "faithfulness",
  summarize: faithfulnessSummaries,
  console(data) {
    return (data as FaithfulnessSummary[])
      .map(
        (group) =>
          `${group.name} · ${group.completed} answers · ${group.errors} errors\n  Mean support ${percent(group.mean)} · ${group.supported} supported · ${group.unsupported} unsupported · ${group.contradicted} contradicted claims`,
      )
      .join("\n");
  },
  html(data) {
    return (data as FaithfulnessSummary[])
      .map(
        (group) => `<section>
<h2>${escape(group.name)} · Faithfulness</h2>
<p>${group.completed} answers · ${group.errors} evaluation errors</p>
<p>Average answer score: ${percent(group.mean)} · Support across all claims: ${percent(group.claimSupport)}</p>
<p>${group.supported} supported · ${group.unsupported} unsupported · ${group.contradicted} contradicted claims</p>
<p>Judgements come from the supplied judge. Source references are validated; semantic support is not independently verified.</p>
${group.cases.map((item) => `<details><summary>${escape(item.name)} · ${percent(item.score)}</summary><table><thead><tr><th>Claim</th><th>Verdict</th><th>Explanation</th><th>Sources</th></tr></thead><tbody>${item.claims.map((claim) => `<tr><td>${escape(claim.text)}</td><td>${escape(claim.verdict)}</td><td>${escape(claim.explanation)}</td><td>${claim.sourceIds.map(escape).join(", ")}</td></tr>`).join("")}</tbody></table></details>`).join("")}
</section>`,
      )
      .join("\n");
  },
};
