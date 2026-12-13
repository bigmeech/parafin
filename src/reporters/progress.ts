import { stripVTControlCharacters } from "node:util";
import { createLogUpdate } from "log-update";
import pc from "picocolors";
import spinners from "cli-spinners";
import type { ProgressEvent } from "../types.js";
import { consoleProgress } from "./console.js";

type Output = NodeJS.WritableStream & { isTTY?: boolean; columns?: number };
export interface ProgressDisplayOptions {
  stream?: Output;
  /** Override terminal detection for embedded displays and tests. */
  interactive?: boolean;
  color?: boolean;
}
const clean = (text: string) =>
  stripVTControlCharacters(text).replace(/[\r\n\t]/g, " ");

/** A live terminal display; redirected output remains append-only. Always call stop. */
export function createProgressDisplay(options: ProgressDisplayOptions = {}) {
  const stream = options.stream ?? process.stdout;
  const interactive =
    options.interactive ??
    Boolean(
      stream.isTTY &&
      process.env.CI === undefined &&
      process.env.TERM !== "dumb",
    );
  const colors = pc.createColors(
    options.color ??
      (interactive &&
        process.env.NO_COLOR === undefined &&
        process.env.FORCE_COLOR !== "0"),
  );
  const update = createLogUpdate(stream, { showCursor: true });
  const started = performance.now();
  const counts = { passed: 0, failed: 0, error: 0, skipped: 0, todo: 0 };
  let total = 0,
    completed = 0,
    frame = 0;
  let active = "Preparing evaluation";
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  const render = () => {
    const ratio = total ? completed / total : 0;
    const width = Math.max(8, Math.min(26, (stream.columns ?? 80) - 35));
    const filled = Math.round(width * ratio);
    const elapsed = ((performance.now() - started) / 1000).toFixed(1);
    update(
      [
        `  ${colors.bold(colors.cyan("PARAFIN"))}  ${colors.dim("SEQUENTIAL EVALUATION")}  ${colors.bold(`${completed}/${total}`)}`,
        `  ${colors.cyan("━".repeat(filled))}${colors.dim("─".repeat(width - filled))}  ${Math.round(ratio * 100)}%  ${colors.dim(elapsed + "s elapsed")}`,
        `  ${colors.cyan(spinners.dots.frames[frame++ % spinners.dots.frames.length]!)} ${clean(active)}`,
        `  ${colors.green(`${counts.passed} passed`)}  ${colors.red(`${counts.failed + counts.error} failed / errors`)}  ${colors.dim(`${counts.skipped} skipped · ${counts.todo} todo`)}`,
      ].join("\n"),
    );
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer) clearInterval(timer);
    if (interactive) {
      update.clear();
      update.done();
    }
  };
  return {
    stop,
    onEvent(event: ProgressEvent) {
      if (stopped) return;
      if (!interactive) {
        stream.write(consoleProgress(event) + "\n");
        return;
      }
      if (event.type === "run:end") {
        stop();
        return;
      }
      total = event.total;
      if (event.type === "case:start") {
        active = `${event.test.name} · attempt ${event.test.attempt}`;
        if (!timer) {
          timer = setInterval(render, spinners.dots.interval);
          timer.unref();
        }
      } else {
        completed = event.current;
        counts[event.test.status]++;
        const status = event.test.status;
        const badge =
          status === "passed"
            ? colors.green("✓ PASS")
            : status === "failed" || status === "error"
              ? colors.red("✕ " + status.toUpperCase())
              : colors.yellow("○ " + status.toUpperCase());
        update.persist(
          `  ${badge}  ${clean(event.test.name)} ${colors.dim(`· attempt ${event.test.attempt} · ${(event.test.durationMs / 1000).toFixed(2)}s`)}`,
        );
        active = "Finalizing hooks and aggregate assertions…";
      }
      render();
    },
  };
}
