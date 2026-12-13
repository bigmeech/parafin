import { stripVTControlCharacters, styleText } from "node:util";
import type { CaseResult, RunReport, ProgressEvent } from "../types.js";
import type { EvaluatorReporter } from "./types.js";
import { defaultEvaluatorReporters } from "./builtins.js";

export interface ConsoleReportOptions {
  /** Auto-detected for terminals; override for snapshots or embedding. */
  color?: boolean;
  reporters?: readonly EvaluatorReporter[];
}

const statuses = {
  passed: { icon: "✓", color: "green", label: "PASS" },
  failed: { icon: "✕", color: "red", label: "FAIL" },
  error: { icon: "!", color: "red", label: "ERROR" },
  skipped: { icon: "–", color: "yellow", label: "SKIP" },
  todo: { icon: "○", color: "cyan", label: "TODO" },
} as const;
const clean = (value: string) =>
  stripVTControlCharacters(value).replace(/\r/g, "");
const singleLine = (value: string) => clean(value).replace(/[\n\t]/g, " ");
const duration = (ms: number) =>
  ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;

export function consoleReport(
  report: RunReport,
  options: ConsoleReportOptions = {},
): string {
  const color =
    options.color ??
    (process.env.NO_COLOR === undefined &&
      process.env.FORCE_COLOR !== "0" &&
      (process.env.FORCE_COLOR !== undefined || Boolean(process.stdout.isTTY)));
  const paint = (style: Parameters<typeof styleText>[0], text: string) =>
    color ? styleText(style, text, { validateStream: false }) : text;
  const rule = paint(
    "dim",
    "  ────────────────────────────────────────────────────────────",
  );
  const lines = [
    "",
    `  ${paint(["bold", "cyan"], "P A R A F I N")}  ${paint("dim", "EVALUATION RUN")}`,
    rule,
  ];
  const groups = new Map<string, CaseResult[]>();
  for (const entry of report.cases) {
    const key = entry.file ?? "Evaluations";
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }
  for (const [file, cases] of groups) {
    lines.push("", `  ${paint("bold", singleLine(file))}`);
    let previousSuite: string | undefined;
    for (const entry of cases) {
      const parts = entry.name.split(" > ");
      const name = parts.pop()!;
      const suite = parts.join(" › ");
      if (suite && suite !== previousSuite)
        lines.push(`    ${paint("dim", singleLine(suite))}`);
      previousSuite = suite;
      const badge = statuses[entry.status];
      const attempt = entry.attempt > 1 ? ` · attempt ${entry.attempt}` : "";
      lines.push(
        `    ${paint(badge.color, badge.icon + " " + badge.label.padEnd(5))} ${singleLine(name)}  ${paint("dim", duration(entry.durationMs) + attempt)}`,
      );
    }
  }
  const failures = report.cases.filter(
    (c) => c.status === "failed" || c.status === "error",
  );
  if (failures.length || report.errors.length) {
    lines.push("", rule, `  ${paint(["bold", "red"], "FAILURE DETAILS")}`);
    for (const [index, entry] of failures.entries()) {
      lines.push(
        "",
        `  ${paint("red", `${index + 1}. ${entry.status.toUpperCase()}`)} ${singleLine(entry.name)} [${entry.attempt}]`,
      );
      if (entry.file)
        lines.push(`     ${paint("dim", singleLine(entry.file))}`);
      for (const line of clean(
        entry.error ?? "No error details recorded.",
      ).split("\n"))
        lines.push(`     ${line}`);
      for (const evaluation of entry.evaluations.filter(
        (e) => e.status === "error",
      )) {
        lines.push(
          `     ${paint("red", "Evaluator: " + singleLine(evaluation.name))}`,
        );
        for (const line of clean(
          evaluation.error ?? "No evaluator error details recorded.",
        ).split("\n"))
          lines.push(`       ${line}`);
      }
    }
    for (const error of report.errors) {
      const [first, ...rest] = clean(error).split("\n");
      lines.push(
        "",
        `  ${paint("red", "ERROR")} ${first}`,
        ...rest.map((line) => `        ${line}`),
      );
    }
  }
  const metricLines: string[] = [];
  for (const reporter of options.reporters ?? defaultEvaluatorReporters) {
    if (!reporter.console) continue;
    const summary = reporter.console(reporter.summarize(report));
    if (summary)
      metricLines.push(
        ...clean(summary)
          .split("\n")
          .map((line) => `    ${line}`),
      );
  }
  if (metricLines.length)
    lines.push(
      "",
      rule,
      `  ${paint("bold", "EVALUATOR RESULTS")}`,
      ...metricLines,
    );
  const counts = Object.keys(statuses)
    .map((status) => {
      const count = report.cases.filter((c) => c.status === status).length;
      return count
        ? paint(
            statuses[status as keyof typeof statuses].color,
            `${count} ${status}`,
          )
        : "";
    })
    .filter(Boolean);
  const passed = report.cases.filter((c) => c.status === "passed").length;
  const verdict =
    failures.length || report.errors.length
      ? paint(["bold", "red"], "✕ RUN FAILED")
      : report.cases.length === 0
        ? paint("yellow", "○ NO TESTS")
        : passed === 0
          ? paint("yellow", "○ NO TESTS EXECUTED")
          : paint(["bold", "green"], "✓ RUN PASSED");
  lines.push(
    "",
    rule,
    `  ${verdict}`,
    `  ${counts.join("  ·  ")}`,
    `  ${passed}/${report.cases.length} passed · ${duration(report.durationMs)} · ${report.errors.length} run errors`,
    "",
  );
  return lines.join("\n");
}

/** Append-only progress remains readable in both terminals and CI logs. */
export function consoleProgress(event: ProgressEvent): string {
  if (event.type === "run:end")
    return `  FINISHED ${event.current}/${event.total} · ${event.errors.length} run errors`;
  const label =
    event.type === "case:start" ? "RUNNING" : event.test.status.toUpperCase();
  const time =
    event.type === "case:end" ? ` · ${duration(event.test.durationMs)}` : "";
  return `  [${event.current}/${event.total}] ${label} ${singleLine(event.test.name)} · attempt ${event.test.attempt}${time}`;
}
