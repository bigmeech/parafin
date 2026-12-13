import { test } from "node:test";
import assert from "node:assert/strict";
import { stripVTControlCharacters } from "node:util";
import { consoleReport, classificationReporter } from "../dist/reporters.js";
import { confusionMatrices } from "../dist/metrics.js";
const entry = (status, options = {}) => ({
  id: status,
  name: "Suite > " + status,
  file: "sample.eval.ts",
  attempt: 1,
  durationMs: 12,
  evaluations: [],
  status,
  ...options,
});
const report = (cases = [], errors = []) => ({
  version: 1,
  startedAt: "now",
  durationMs: 1500,
  cases,
  errors,
});

test("console groups suites, displays every outcome and isolates multiline failures", () => {
  const input = report(
    [
      entry("passed"),
      entry("failed", { attempt: 2, error: "Expected true\nReceived false" }),
      entry("error", {
        name: "Other > provider",
        evaluations: [
          {
            name: "judge",
            status: "error",
            error: "Provider unavailable\nTry later",
          },
          { name: "unknown", status: "error" },
        ],
      }),
      entry("skipped"),
      entry("todo"),
      entry("passed", { file: "second.eval.ts", name: "plain" }),
    ],
    ["afterEval failed\nDataset threshold missed"],
  );
  const text = consoleReport(input, { color: false });
  for (const word of [
    "PASS",
    "FAIL",
    "ERROR",
    "SKIP",
    "TODO",
    "FAILURE DETAILS",
    "RUN FAILED",
    "attempt 2",
    "1.50s",
    "2/6 passed",
    "1 run errors",
    "Provider unavailable",
    "No error details recorded.",
    "No evaluator error details recorded.",
    "Dataset threshold missed",
  ])
    assert.ok(text.includes(word), word);
  assert.equal(
    text.split("\n").filter((line) => line === "  sample.eval.ts").length,
    1,
  );
  assert.ok(!text.includes("\x1b"));
  assert.match(text, /Expected true\n {5}Received false/);
});

test("console handles empty runs, skipped runs, color and hostile terminal text", () => {
  assert.match(consoleReport(report(), { color: false }), /NO TESTS/);
  assert.match(
    consoleReport(report([entry("skipped")]), { color: false }),
    /NO TESTS EXECUTED/,
  );
  const input = report([
    entry("passed", { file: undefined, name: "unsafe\x1b[2J\nname\tend\r" }),
  ]);
  const plain = consoleReport(input, { color: false, reporters: [] });
  const colored = consoleReport(input, { color: true, reporters: [] });
  assert.match(plain, /unsafe name end/);
  assert.ok(colored.includes("\x1b["));
  assert.equal(stripVTControlCharacters(colored), plain);
  assert.ok(!colored.includes("\x1b[2J"));
  assert.match(plain, /RUN PASSED/);
});

test("automatic color follows NO_COLOR, FORCE_COLOR and terminal detection", () => {
  const oldNo = process.env.NO_COLOR,
    oldForce = process.env.FORCE_COLOR;
  const tty = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");
  try {
    delete process.env.NO_COLOR;
    delete process.env.FORCE_COLOR;
    Object.defineProperty(process.stdout, "isTTY", {
      value: false,
      configurable: true,
    });
    assert.ok(!consoleReport(report()).includes("\x1b"));
    Object.defineProperty(process.stdout, "isTTY", {
      value: true,
      configurable: true,
    });
    assert.ok(consoleReport(report()).includes("\x1b"));
    process.env.FORCE_COLOR = "0";
    assert.ok(!consoleReport(report()).includes("\x1b"));
    process.env.FORCE_COLOR = "1";
    assert.ok(consoleReport(report()).includes("\x1b"));
    process.env.NO_COLOR = "";
    assert.ok(!consoleReport(report()).includes("\x1b"));
  } finally {
    if (oldNo === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = oldNo;
    if (oldForce === undefined) delete process.env.FORCE_COLOR;
    else process.env.FORCE_COLOR = oldForce;
    if (tty) Object.defineProperty(process.stdout, "isTTY", tty);
    else delete process.stdout.isTTY;
  }
});

test("evaluator console plugins compose and classification displays undefined metrics honestly", () => {
  const matrices = confusionMatrices(report(), [
    { name: "Empty", labels: ["a", "b"] },
  ]);
  assert.match(
    classificationReporter.console(matrices),
    /Accuracy N\/A.*Macro F1 N\/A/,
  );
  const plugin = {
    id: "example",
    summarize: () => 42,
    html: () => "",
    console: (value) => `Custom score ${value}`,
  };
  assert.match(
    consoleReport(report(), { color: false, reporters: [plugin] }),
    /EVALUATOR RESULTS\n {4}Custom score 42/,
  );
});
