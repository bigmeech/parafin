import {
  confidenceSummaries,
  type ConfidenceSummary,
} from "../evals/classification-confidence.js";
import type { EvaluatorReporter } from "./types.js";
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const score = (value: number | null) =>
  value === null ? "N/A" : value.toFixed(4);
function chart(
  title: string,
  xLabel: string,
  yLabel: string,
  points: [number, number][],
  diagonal = false,
): string {
  const path = points
    .map(([x, y]) => `${50 + x * 300},${250 - y * 200}`)
    .join(" ");
  return `<figure style="margin:0"><svg viewBox="0 0 400 300" role="img" aria-label="${title}" style="width:100%;max-width:460px"><title>${title}</title><path d="M50 50V250H350" fill="none" stroke="#94a3b8"/>${diagonal ? '<path d="M50 250L350 50" stroke="#94a3b8" stroke-dasharray="5 5"/>' : ""}<polyline points="${path}" fill="none" stroke="#2563eb" stroke-width="3"/>${points.map(([x, y]) => `<circle cx="${50 + x * 300}" cy="${250 - y * 200}" r="4" fill="#2563eb"/>`).join("")}<g fill="#334155" font-size="12"><text x="45" y="270">0</text><text x="345" y="270">1</text><text x="30" y="55">1</text><text x="130" y="292">${xLabel}</text><text x="55" y="30">${yLabel}</text></g></svg><figcaption>${title}${points.length ? "" : " — insufficient data"}</figcaption></figure>`;
}
export const classificationConfidenceReporter: EvaluatorReporter = {
  id: "classification-confidence",
  summarize: confidenceSummaries,
  console(data) {
    return (data as ConfidenceSummary[])
      .map(
        (s) =>
          `${s.name} · ${s.samples} observations · ${s.errors} errors\n  ROC AUC ${score(s.rocAuc)} · Average precision ${score(s.averagePrecision)}\n  Brier ${score(s.brierScore)} · Log loss ${score(s.logLoss)} · Calibration error ${score(s.expectedCalibrationError)}`,
      )
      .join("\n");
  },
  html(data) {
    return (data as ConfidenceSummary[])
      .map((s) => {
        const roc: [number, number][] =
          s.rocAuc === null
            ? []
            : s.thresholds.map((p) => [p.falsePositiveRate!, p.recall!]);
        // Step curve uses the precision of the newly included score group.
        const pr: [number, number][] = [];
        if (s.averagePrecision !== null)
          for (let i = 1; i < s.thresholds.length; i++) {
            const p = s.thresholds[i]!,
              previous = s.thresholds[i - 1]!;
            pr.push(
              [previous.recall!, p.precision!],
              [p.recall!, p.precision!],
            );
          }
        const calibration: [number, number][] = s.calibration
          .filter((b) => b.count)
          .map((b) => [b.meanProbability!, b.positiveRate!]);
        const rows = [...(s.selected ? [s.selected] : []), ...s.thresholds];
        return `<section><h2>${escape(s.name)} · Classification confidence</h2>
<p>${s.samples} observations · ${s.errors} errors. Positive category: ${s.definition ? escape(s.definition.positive) : "Unknown (no completed evaluations)"}.</p>
<p><strong>ROC AUC ${score(s.rocAuc)} · Average precision ${score(s.averagePrecision)}</strong></p>
<p>Brier score ${score(s.brierScore)} · Log loss ${score(s.logLoss)} · Calibration error ${score(s.expectedCalibrationError)} (lower is better).</p>
<div style="display:flex;flex-wrap:wrap">${chart("ROC curve", "False-positive rate", "Recall", roc, true)}${chart("Precision–recall curve", "Recall", "Precision", pr)}${chart("Calibration", "Mean probability", "Observed positive fraction", calibration, true)}</div>
<p>Probabilities refer to the positive category. Scores equal to the cutoff predict positive. Ties enter curves together. N/A means the metric is undefined. Thresholds shown here are descriptive; choose a cutoff on validation data and evaluate it on separate test data.</p>
<details open><summary>Threshold comparison</summary><table><thead><tr><th>Cutoff</th><th>TP</th><th>FP</th><th>TN</th><th>FN</th><th>Accuracy</th><th>Precision</th><th>Recall</th><th>Specificity</th><th>FPR</th><th>F1</th></tr></thead><tbody>${rows.map((p, i) => `<tr><th>${i === 0 && s.selected ? "Configured: " : ""}${p.threshold === null ? "Predict none" : score(p.threshold)}</th>${[p.tp, p.fp, p.tn, p.fn].map((n) => `<td>${n}</td>`).join("")}${[p.accuracy, p.precision, p.recall, p.specificity, p.falsePositiveRate, p.f1].map((n) => `<td>${score(n)}</td>`).join("")}</tr>`).join("")}</tbody></table></details>
<details><summary>Calibration bins</summary><table><thead><tr><th>Probability interval</th><th>Count</th><th>Mean probability</th><th>Positive fraction</th></tr></thead><tbody>${s.calibration.map((b, i) => `<tr><th>[${score(b.lower)}, ${score(b.upper)}${i === s.calibration.length - 1 ? "]" : ")"}</th><td>${b.count}</td><td>${score(b.meanProbability)}</td><td>${score(b.positiveRate)}</td></tr>`).join("")}</tbody></table></details>
<details><summary>Individual predictions</summary><table><thead><tr><th>Test</th><th>Expected</th><th>Probability</th><th>Predicted</th><th>Correct</th></tr></thead><tbody>${s.cases.map((c) => `<tr><td>${escape(c.name)}</td><td>${escape(c.expected)}</td><td>${score(c.probability)}</td><td>${escape(c.predicted)}</td><td>${c.correct ? "Yes" : "No"}</td></tr>`).join("")}</tbody></table></details></section>`;
      })
      .join("\n");
  },
};
