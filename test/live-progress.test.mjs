import { test } from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import { createProgressDisplay } from "../dist/reporters.js";
const event = (type, status = "passed", current = 1, total = 1) => ({
  type,
  current,
  total,
  test: {
    id: "case",
    name: "Suite > Check\x1b[2J",
    attempt: 1,
    status,
    durationMs: 1200,
    evaluations: [],
  },
});
function output() {
  const stream = new PassThrough();
  let text = "";
  stream.on("data", (chunk) => {
    text += chunk.toString();
  });
  return { stream, read: () => text };
}

test("live display animates, shows totals, persists outcomes and preserves the cursor", async () => {
  const out = output();
  out.stream.columns = 60;
  out.stream.isTTY = true;
  const display = createProgressDisplay({
    stream: out.stream,
    interactive: true,
    color: true,
  });
  display.onEvent(event("case:start", "passed", 1, 5));
  const first = out.read();
  await delay(100);
  assert.ok(
    out.read().length > first.length,
    "spinner refreshes while a case runs",
  );
  for (const [i, status] of [
    "passed",
    "failed",
    "error",
    "skipped",
    "todo",
  ].entries()) {
    display.onEvent(event("case:end", status, i + 1, 5));
  }
  display.onEvent({ type: "run:end", current: 5, total: 5, errors: [] });
  const completed = out.read();
  display.stop();
  display.onEvent(event("case:start"));
  await delay(100);
  assert.equal(out.read(), completed, "no writes after stop");
  const plain = stripVTControlCharacters(completed);
  for (const text of [
    "PARAFIN",
    "SEQUENTIAL EVALUATION",
    "5/5",
    "100%",
    "1.20s",
    "Finalizing hooks",
    "PASS",
    "FAILED",
    "ERROR",
    "SKIPPED",
    "TODO",
  ])
    assert.ok(plain.includes(text), text);
  assert.ok(!completed.includes("\x1b[?25l"), "cursor is never hidden");
  assert.ok(
    !completed.includes("\x1b[2J"),
    "untrusted clearing command removed",
  );
});

test("plain progress is append-only with no control sequences", () => {
  const out = output();
  const display = createProgressDisplay({
    stream: out.stream,
    interactive: false,
  });
  display.onEvent(event("case:start"));
  display.onEvent(event("case:end"));
  display.onEvent({ type: "run:end", current: 1, total: 1, errors: [] });
  display.stop();
  assert.match(out.read(), /RUNNING[\s\S]*PASSED[\s\S]*FINISHED/);
  assert.ok(!out.read().includes("\x1b"));
});

test("terminal detection respects CI, dumb terminals and color preferences", () => {
  const saved = Object.fromEntries(
    ["CI", "TERM", "NO_COLOR", "FORCE_COLOR"].map((key) => [
      key,
      process.env[key],
    ]),
  );
  try {
    for (const key of Object.keys(saved)) delete process.env[key];
    const fallback = output();
    const nonTTY = createProgressDisplay({ stream: fallback.stream });
    nonTTY.onEvent(event("case:start"));
    nonTTY.stop();
    assert.match(fallback.read(), /RUNNING/);
    for (const env of [
      { CI: "1" },
      { TERM: "dumb" },
      { NO_COLOR: "1" },
      { FORCE_COLOR: "0" },
      {},
    ]) {
      for (const key of Object.keys(saved)) delete process.env[key];
      Object.assign(process.env, env);
      const out = output();
      out.stream.isTTY = true;
      const display = createProgressDisplay({ stream: out.stream });
      display.onEvent(event("case:start"));
      display.stop();
      if (env.CI || env.TERM) assert.match(out.read(), /RUNNING/);
      else assert.match(stripVTControlCharacters(out.read()), /PARAFIN/);
      if (env.NO_COLOR || env.FORCE_COLOR)
        assert.ok(!out.read().includes("\x1b[36m"));
    }
    const narrow = output();
    narrow.stream.columns = 20;
    const display = createProgressDisplay({
      stream: narrow.stream,
      interactive: true,
      color: false,
    });
    display.onEvent(event("case:end", "skipped", 0, 0));
    display.stop();
    assert.match(stripVTControlCharacters(narrow.read()), /0%/);
    const unused = createProgressDisplay({ interactive: false });
    unused.stop();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
