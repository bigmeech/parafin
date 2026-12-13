import type { RunReport } from "../types.js";

/** Reporter plugins are trusted code, like evaluators. Escape untrusted HTML. */
export interface EvaluatorReporter {
  readonly id: string;
  summarize(report: RunReport): unknown;
  html(summary: unknown): string;
  /** Plain-text console section; the shared reporter handles colour and layout. */
  console?(summary: unknown): string;
  /** Optional browser code; receives summaries and the shared case-filter helpers. */
  readonly script?: string;
}
