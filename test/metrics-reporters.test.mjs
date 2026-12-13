import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { confusionMatrices } from "../dist/metrics.js";
import { consoleReport, htmlReport, writeReport } from "../dist/reporters.js";
const report = (cases) => ({
  version: 1,
  startedAt: "2026-01-01T00:00:00Z",
  durationMs: 25,
  cases,
  errors: [],
});
const observation = (
  expected,
  predicted,
  name = "task",
  labels = ["a", "b", "c"],
) => ({
  name,
  status: "completed",
  durationMs: 1,
  result: {
    value: expected === predicted,
    classification: { expected, predicted, labels },
  },
});
const record = (evaluations, id = "case") => ({
  id,
  name: "case",
  attempt: 1,
  status: "passed",
  durationMs: 2,
  evaluations,
});
test("multiclass orientation, supports and one-versus-rest metrics", () => {
  const r = report([
    record([
      observation("a", "a"),
      observation("a", "b"),
      observation("b", "b"),
      observation("c", "a"),
    ]),
  ]);
  const m = confusionMatrices(r)[0];
  assert.deepEqual(m.counts, [
    [1, 1, 0],
    [0, 1, 0],
    [1, 0, 0],
  ]);
  assert.equal(m.accuracy, 0.5);
  assert.deepEqual(m.perClass[0], {
    label: "a",
    tp: 1,
    fp: 1,
    fn: 1,
    tn: 1,
    support: 2,
    precision: 0.5,
    recall: 0.5,
    f1: 0.5,
  });
  assert.equal(m.perClass[2].precision, null);
  assert.equal(m.perClass[2].recall, 0);
});
test("groups tasks and ordered label sets without conflating cases", () => {
  const m = confusionMatrices(
    report([
      record([
        observation("a", "a"),
        observation("a", "a", "other"),
        observation("a", "a", "task", ["b", "a"]),
      ]),
    ]),
  );
  assert.equal(m.length, 3);
  assert.deepEqual(m[2].labels, ["b", "a"]);
  assert.equal(m[0].cases[0].caseId, "case");
});
test("nonclassification scores and evaluator errors do not enter matrices", () => {
  assert.deepEqual(
    confusionMatrices(
      report([
        record([
          { name: "score", status: "completed", result: { value: 1 } },
          { name: "broken", status: "error" },
        ]),
      ]),
    ),
    [],
  );
  assert.deepEqual(confusionMatrices(report([])), []);
});
test("invalid observations fail explicitly", () => {
  for (const [a, b] of [
    ["x", "a"],
    ["a", "x"],
  ])
    assert.throws(
      () => confusionMatrices(report([record([observation(a, b)])])),
      /Invalid classification/,
    );
});
test("unobserved class metrics are undefined instead of perfect", () => {
  const m = confusionMatrices(report([record([observation("a", "a")])]))[0];
  assert.equal(m.perClass[2].f1, null);
  assert.equal(m.perClass[2].recall, null);
});
test("console report shows separate failures, attempts and global errors", () => {
  const r = report([
    { ...record([]), status: "failed", attempt: 2, error: "wrong" },
  ]);
  r.errors = ["setup failure"];
  const text = consoleReport(r);
  assert.match(text, /FAILED.*\[2\][\s\S]*wrong/);
  assert.match(text, /ERROR setup failure/);
  assert.match(text, /0\/1 passed/);
});
test("HTML round-trips report data safely including script termination and unicode separators", () => {
  const r = report([
    record([
      {
        name: "danger",
        status: "completed",
        durationMs: 1,
        result: { value: "</script><script>alert(1)</script>\u2028\u2029" },
      },
    ]),
  ]);
  const html = htmlReport(r, "<title>&\"'");
  assert.ok(html.includes("&lt;title&gt;&amp;&quot;&#39;"));
  const payload = html.match(
    /<script type="application\/json" id="data">(.*?)<\/script>/s,
  )[1];
  assert.deepEqual(JSON.parse(payload).report, r);
  assert.ok(!payload.includes("<"));
  assert.ok(!payload.includes("\u2028"));
});
test("writeReport creates parent directories and preserves contents", async () => {
  const dir = await mkdtemp(join(tmpdir(), "parafin-write-"));
  try {
    const path = join(dir, "nested", "report.json");
    await writeReport(path, "first");
    await writeReport(path, "second");
    assert.equal(await readFile(path, "utf8"), "second");
    await assert.rejects(writeReport(dir, "bad"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
