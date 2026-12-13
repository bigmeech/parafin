import { test as unit, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { classification } from "../dist/evals/classification.js";
import {
  confusionMatrices,
  describe,
  it,
  afterEval,
  expect,
  run,
  resetRegistry,
} from "../dist/index.js";
import { jsonReport, htmlReport } from "../dist/reporters.js";
const empty = () => ({
  version: 1,
  startedAt: "",
  durationMs: 0,
  cases: [],
  errors: [],
});
function data(evaluator, rows) {
  const report = empty();
  report.cases = rows.map(([expected, predicted], i) => ({
    id: String(i),
    name: String(i),
    status: "passed",
    attempt: 1,
    durationMs: 0,
    evaluations: [
      {
        name: evaluator.name,
        status: "completed",
        durationMs: 0,
        result: evaluator.evaluate(
          { expected, predicted },
          { signal: new AbortController().signal },
        ),
      },
    ],
  }));
  return report;
}
beforeEach(() => resetRegistry());
unit(
  "binary metrics use explicit positive label with independent expected counts",
  () => {
    const e = classification({
      labels: ["no", "yes"],
      positive: "yes",
      name: "binary",
    });
    const r = data(e, [
      ["yes", "yes"],
      ["yes", "yes"],
      ["yes", "no"],
      ["no", "yes"],
      ["no", "no"],
      ["no", "no"],
      ["no", "no"],
    ]);
    const m = e.summarize(r);
    assert.deepEqual(m.counts, [
      [3, 1],
      [1, 2],
    ]);
    assert.equal(m.accuracy, 5 / 7);
    assert.deepEqual(m.binary, {
      label: "yes",
      tp: 2,
      fp: 1,
      fn: 1,
      tn: 3,
      support: 3,
      precision: 2 / 3,
      recall: 2 / 3,
      f1: 2 / 3,
      specificity: 3 / 4,
      falsePositiveRate: 1 / 4,
      falseNegativeRate: 1 / 3,
      negativePredictiveValue: 3 / 4,
    });
    assert.equal(m.balancedAccuracy, (3 / 4 + 2 / 3) / 2);
  },
);
unit("multiclass averages handle imbalance", () => {
  const e = classification({ labels: ["a", "b", "c"] });
  const m = e.summarize(
    data(e, [
      ["a", "a"],
      ["a", "a"],
      ["a", "b"],
      ["b", "b"],
      ["c", "a"],
    ]),
  );
  assert.equal(m.binary, null);
  assert.equal(m.micro.f1, 0.6);
  assert.equal(m.macro.precision, (2 / 3 + 1 / 2) / 2);
  assert.equal(m.macro.recall, (2 / 3 + 1 + 0) / 3);
  assert.equal(m.weighted.precision, ((2 / 3) * 3 + 0.5) / 4);
  assert.equal(m.weighted.recall, 0.6);
  assert.equal(m.weighted.f1, ((2 / 3) * 3 + 2 / 3) / 5);
});
unit("empty summaries keep configured labels and undefined metrics", () => {
  const e = classification({ labels: ["a", "b"], positive: "a" });
  const m = e.summarize(empty());
  assert.equal(m.samples, 0);
  assert.deepEqual(m.counts, [
    [0, 0],
    [0, 0],
  ]);
  assert.equal(m.accuracy, null);
  assert.equal(m.binary.specificity, null);
  assert.equal(m.macro.precision, null);
  assert.equal(m.weighted.f1, null);
});
unit("positive-class definitions never share aggregation groups", () => {
  const a = classification({ labels: ["a", "b"], positive: "a" }),
    b = classification({ labels: ["a", "b"], positive: "b" });
  const report = data(a, [["a", "a"]]);
  report.cases.push(...data(b, [["b", "a"]]).cases);
  assert.equal(confusionMatrices(report).length, 2);
  assert.equal(a.summarize(report).binary.tp, 1);
  assert.equal(b.summarize(report).binary.fn, 1);
});
unit("definition is immutable against caller and result mutation", () => {
  const options = { name: "original", labels: ["a", "b"], positive: "a" };
  const e = classification(options);
  options.name = "changed";
  options.positive = "b";
  options.labels.push("c");
  const r = e.evaluate({ expected: "a", predicted: "a" }, {});
  r.classification.labels.push("c");
  assert.throws(
    () => e.evaluate({ expected: "c", predicted: "c" }, {}),
    /Unknown/,
  );
  assert.equal(e.summarize(empty()).positive, "a");
  assert.equal(e.name, "original");
  assert.match(
    e.evaluate({ expected: "a", predicted: "b" }, {}).explanation,
    /Expected a; predicted b/,
  );
});
unit(
  "invalid evaluator definitions and persisted observations fail fast",
  () => {
    for (const labels of [
      ["a", ""],
      ["a", "  "],
      ["a", 1],
    ])
      assert.throws(() => classification({ labels }), /nonempty/);
    assert.throws(
      () => classification({ labels: ["a", "b"], name: "" }),
      /name/,
    );
    assert.throws(
      () => classification({ labels: ["a", "b", "c"], positive: "a" }),
      /binary/,
    );
    for (const definition of [
      { name: "x", labels: ["a"] },
      { name: "x", labels: ["a", "a"] },
      { name: "x", labels: ["a", ""] },
      { name: "x", labels: ["a", "b"], positive: "x" },
      { name: "x", labels: ["a", "b", "c"], positive: "a" },
    ])
      assert.throws(() => confusionMatrices(empty(), [definition]), /Invalid/);
  },
);
unit(
  "aggregate hooks see only their suite and assertions fail the run",
  async () => {
    const e = classification({ labels: ["a", "b"] });
    describe("first", () => {
      it("case", async ({ evaluate }) => {
        await evaluate(e, { expected: "a", predicted: "b" });
      });
      afterEval(({ report }) => {
        expect(e.summarize(report).samples).toBe(1);
        expect(e.summarize(report).accuracy).toBe(1);
      });
    });
    describe("second", () => {
      it("case", () => {});
      afterEval(({ report }) => expect(report.cases.length).toBe(1));
    });
    const report = await run();
    assert.equal(report.errors.length, 1);
    assert.match(report.errors[0], /afterEval first.*AssertionError/);
    assert.equal(report.cases.length, 2);
  },
);
unit(
  "aggregate hooks cannot mutate completed cases and skip inactive suites",
  async () => {
    describe.skip("inactive", () => {
      it("skip", () => {});
      afterEval(() => {
        throw Error("never");
      });
    });
    it("active", () => {});
    afterEval(({ report }) => {
      report.cases.length = 0;
    });
    const report = await run();
    assert.equal(report.errors.length, 0);
    assert.equal(report.cases.length, 2);
  },
);
unit(
  "aggregate hooks support async callbacks and bounded timeouts",
  async () => {
    it("active", () => {});
    afterEval(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    const report = await run({ timeout: 5 });
    assert.match(report.errors[0], /Timed out/);
  },
);
unit("JSON and HTML expose aggregation results", () => {
  const e = classification({ labels: ["a", "b"], positive: "a" });
  const r = data(e, [
    ["a", "a"],
    ["b", "a"],
  ]);
  const json = JSON.parse(jsonReport(r));
  assert.equal(json.classification[0].binary.fp, 1);
  const html = htmlReport(r);
  assert.match(html, /Balanced accuracy/);
  assert.match(html, /False-positive rate/);
  assert.match(html, /"weighted"/);
});
