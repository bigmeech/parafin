import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  classificationConfidence,
  confidenceSummaries,
} from "../dist/evals/classification-confidence.js";
import { classificationConfidence as exported } from "../dist/evals/index.js";
import {
  classificationConfidenceReporter as reporter,
  htmlReport,
  jsonReport,
  writeEvaluatorReports,
} from "../dist/reporters.js";
import { it, run, resetRegistry, expect } from "../dist/index.js";
const options = { labels: ["no", "yes"], positive: "yes" };
const context = () => ({ signal: new AbortController().signal });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);
const report = (evaluations) => ({
  version: 1,
  startedAt: "now",
  durationMs: 0,
  errors: [],
  cases: [
    {
      id: "id",
      name: "case <script>",
      attempt: 1,
      status: "failed",
      durationMs: 0,
      evaluations,
    },
  ],
});
const record = (value, name = "classification-confidence") => ({
  name,
  reporter: "classification-confidence",
  status: "completed",
  durationMs: 0,
  result: value,
});
const records = (ev, rows) =>
  rows.map(([expected, probability]) =>
    record(ev.evaluate({ expected, probability }, context()), ev.name),
  );
const summarize = (rows, extra = {}) => {
  const ev = classificationConfidence({ ...options, ...extra });
  return ev.summarize(report(records(ev, rows)));
};

test("confidence metrics match a hand-calculated ranking and calibration bins", () => {
  assert.equal(exported, classificationConfidence);
  const s = summarize(
    [
      ["no", 0.1],
      ["no", 0.4],
      ["yes", 0.35],
      ["yes", 0.8],
    ],
    { bins: 2 },
  );
  close(s.rocAuc, 0.75);
  close(s.averagePrecision, 5 / 6);
  close(s.brierScore, 0.158125);
  close(s.expectedCalibrationError, 0.0875);
  close(
    s.logLoss,
    -(Math.log(0.9) + Math.log(0.6) + Math.log(0.35) + Math.log(0.8)) / 4,
  );
  assert.deepEqual(s.selected, {
    threshold: 0.5,
    tp: 1,
    fp: 0,
    tn: 2,
    fn: 1,
    accuracy: 0.75,
    precision: 1,
    recall: 0.5,
    specificity: 1,
    falsePositiveRate: 0,
    f1: 2 / 3,
  });
  assert.deepEqual(
    s.thresholds.map((p) => p.threshold),
    [null, 0.8, 0.4, 0.35, 0.1],
  );
  close(s.calibration[0].meanProbability, 0.85 / 3);
  close(s.calibration[0].positiveRate, 1 / 3);
  assert.equal(s.samples, 4);
});

test("tied scores, reversed ranking, exact cutoffs and probability boundaries", () => {
  const tied = summarize([
    ["yes", 0.5],
    ["no", 0.5],
  ]);
  assert.equal(tied.rocAuc, 0.5);
  assert.equal(tied.averagePrecision, 0.5);
  assert.equal(tied.thresholds.length, 2);
  assert.equal(tied.selected.fp, 1);
  assert.deepEqual(
    tied.thresholds,
    summarize([
      ["no", 0.5],
      ["yes", 0.5],
    ]).thresholds,
  );
  const perfect = summarize(
    [
      ["yes", 1],
      ["no", 0],
    ],
    { threshold: 1 },
  );
  assert.equal(perfect.rocAuc, 1);
  assert.equal(perfect.averagePrecision, 1);
  assert.equal(perfect.brierScore, 0);
  assert.equal(perfect.calibration[9].count, 1);
  assert.equal(perfect.calibration[0].count, 1);
  const bad = summarize(
    [
      ["yes", 0],
      ["no", 1],
    ],
    { threshold: 0 },
  );
  assert.equal(bad.rocAuc, 0);
  assert.equal(bad.averagePrecision, 0.5);
  assert.equal(bad.brierScore, 1);
  assert.ok(Number.isFinite(bad.logLoss));
  assert.ok(bad.logLoss > 34);
  assert.equal(bad.selected.fn, 0);
  assert.equal(bad.selected.fp, 1);
  const none = summarize(
    [
      ["no", 0.2],
      ["yes", 0.4],
    ],
    { threshold: 1 },
  );
  assert.equal(none.selected.precision, null);
  assert.equal(none.selected.recall, 0);
});

test("single-class and empty data produce explicit undefined metrics", () => {
  const negative = summarize([["no", 0]]);
  assert.equal(negative.rocAuc, null);
  assert.equal(negative.averagePrecision, null);
  assert.equal(negative.selected.f1, null);
  const positive = summarize([["yes", 1]]);
  assert.equal(positive.rocAuc, null);
  assert.equal(positive.averagePrecision, 1);
  assert.equal(positive.selected.specificity, null);
  const empty = summarize([]);
  assert.equal(empty.samples, 0);
  assert.equal(empty.brierScore, null);
  assert.equal(empty.selected.accuracy, null);
  assert.equal(empty.thresholds.length, 0);
  const errors = confidenceSummaries(
    report([
      {
        name: "errors",
        reporter: "classification-confidence",
        status: "error",
      },
    ]),
  )[0];
  assert.equal(errors.errors, 1);
  assert.equal(errors.definition, null);
  assert.equal(errors.selected, null);
});

test("invalid definitions and observations are rejected and cancellation works", () => {
  for (const labels of [
    [],
    ["yes"],
    ["yes", "yes"],
    ["yes", "no", "other"],
    ["yes", ""],
    ["yes", 1],
    new Array(2),
  ])
    assert.throws(() => classificationConfidence({ ...options, labels }));
  for (const bins of [0, 101, 1.5, NaN])
    assert.throws(() => classificationConfidence({ ...options, bins }));
  for (const name of ["", " ", 3])
    assert.throws(() => classificationConfidence({ ...options, name }));
  assert.throws(() =>
    classificationConfidence({ ...options, positive: "other" }),
  );
  for (const p of [-1, 1.1, NaN, Infinity, ".5"]) {
    assert.throws(() => classificationConfidence({ ...options, threshold: p }));
    assert.throws(() =>
      classificationConfidence(options).evaluate(
        { expected: "yes", probability: p },
        context(),
      ),
    );
  }
  const ev = classificationConfidence(options);
  assert.throws(() =>
    ev.evaluate({ expected: "other", probability: 0.5 }, context()),
  );
  const abort = new AbortController();
  abort.abort();
  assert.throws(() =>
    ev.evaluate(
      { expected: "yes", probability: 0.5 },
      { signal: abort.signal },
    ),
  );
  assert.throws(() => confidenceSummaries(report([record({})])), /Missing/);
  const saved = ev.evaluate({ expected: "yes", probability: 0.5 }, context());
  saved.confidence.labels = null;
  assert.throws(
    () => confidenceSummaries(report([record(saved)])),
    /exactly two/,
  );
});

test("snapshots, names and replayed summaries cannot silently mix definitions", () => {
  const labels = ["no", "yes"];
  const ev = classificationConfidence({
    labels,
    positive: "yes",
    name: "task",
  });
  labels[0] = "changed";
  const input = { expected: "yes", probability: 0.7 };
  const value = ev.evaluate(input, context());
  input.probability = 0;
  value.value.brierScore = 999;
  value.value.predicted = "no";
  const result = ev.summarize(
    report([
      record(value, "task"),
      { name: "task", reporter: "classification-confidence", status: "error" },
      { name: "ignored", reporter: "classification", status: "error" },
    ]),
  );
  close(result.brierScore, 0.09);
  assert.equal(result.cases[0].predicted, "yes");
  assert.equal(result.errors, 1);
  result.definition.labels[0] = "mutated";
  assert.equal(
    ev.summarize(report([record(value, "task")])).definition.labels[0],
    "no",
  );
  const other = classificationConfidence({
    ...options,
    name: "task",
    threshold: 0.8,
  });
  assert.throws(
    () =>
      ev.summarize(
        report([
          ...records(ev, [["yes", 0.7]]),
          ...records(other, [["yes", 0.7]]),
        ]),
      ),
    /Conflicting/,
  );
  assert.equal(
    confidenceSummaries(
      report([
        ...records(ev, [["yes", 0.7]]),
        ...records(classificationConfidence(options), [["no", 0.1]]),
      ]),
    ).length,
    2,
  );
  const errorFirst = confidenceSummaries(
    report([
      { name: "task", reporter: "classification-confidence", status: "error" },
      ...records(ev, [["yes", 0.7]]),
    ]),
  );
  assert.equal(errorFirst[0].samples, 1);
});

test("reporter renders curves, nulls, escaping and standalone HTML with JSON", async () => {
  const ev = classificationConfidence({
    labels: ["<no>", "<yes>"],
    positive: "<yes>",
    name: "<script>",
  });
  const r = report(
    records(ev, [
      ["<yes>", 0.8],
      ["<no>", 0.1],
    ]),
  );
  const data = reporter.summarize(r);
  const html = reporter.html(data);
  assert.match(html, /ROC curve/);
  assert.match(html, /Precision–recall curve/);
  assert.match(html, /Calibration bins/);
  assert.ok(!html.includes("<script>"));
  assert.match(html, /&#60;script&#62;/);
  assert.match(html, /Predict none/);
  assert.match(html, /Configured/);
  assert.match(html, /Yes/);
  assert.match(reporter.console(data), /ROC AUC 1.0000/);
  assert.match(reporter.html([summarize([["yes", 0.1]])]), /No/);
  assert.match(reporter.html([summarize([])]), /insufficient data/);
  const errorData = reporter.summarize(
    report([
      { name: "bad", reporter: "classification-confidence", status: "error" },
    ]),
  );
  assert.match(reporter.html(errorData), /Unknown/);
  assert.match(reporter.console(errorData), /N\/A/);
  assert.match(htmlReport(r), /Classification confidence/);
  assert.match(jsonReport(r), /rocAuc/);
  const dir = await mkdtemp(join(tmpdir(), "parafin-confidence-"));
  try {
    const paths = await writeEvaluatorReports(join(dir, "index.html"), r);
    assert.equal(paths.length, 1);
    assert.match(await readFile(paths[0].path, "utf8"), /ROC curve/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("runner records repeated observations and errors separately from wrong predictions", async () => {
  resetRegistry();
  const ev = classificationConfidence(options);
  it("wrong prediction", async ({ evaluate }) => {
    const r = await evaluate(ev, { expected: "yes", probability: 0.2 });
    expect(r.value.correct).toBe(true);
  });
  it("invalid score", async ({ evaluate }) => {
    await evaluate(ev, { expected: "yes", probability: 2 });
  });
  const r = await run({ repeat: 2 });
  const s = ev.summarize(r);
  assert.equal(s.samples, 2);
  assert.equal(s.errors, 2);
  assert.equal(s.selected.fn, 2);
  assert.equal(r.cases.filter((c) => c.status === "failed").length, 2);
  resetRegistry();
});

test("ROC AUC agrees with pairwise ranking on every small tied-score fixture", () => {
  const scores = [0, 0.5, 1];
  for (const a of scores)
    for (const b of scores)
      for (const c of scores)
        for (const d of scores) {
          const positive = [a, b],
            negative = [c, d];
          let wins = 0;
          for (const p of positive)
            for (const n of negative) wins += p > n ? 1 : p === n ? 0.5 : 0;
          const result = summarize([
            ["yes", a],
            ["no", c],
            ["yes", b],
            ["no", d],
          ]);
          close(result.rocAuc, wins / 4);
          assert.equal(result.thresholds.at(-1).recall, 1);
          assert.equal(result.thresholds.at(-1).falsePositiveRate, 1);
        }
});
