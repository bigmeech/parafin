import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { retrieval, retrievalSummaries } from "../dist/evals/retrieval.js";
import {
  retrieval as exported,
  precisionAtK,
  recallAtK,
  reciprocalRank,
  ndcg,
} from "../dist/evals/index.js";
import {
  retrievalReporter,
  htmlReport,
  jsonReport,
  writeEvaluatorReports,
} from "../dist/reporters.js";
import { it, run, resetRegistry, expect } from "../dist/index.js";
const context = () => ({ signal: new AbortController().signal });
const input = {
  query: "Office policy",
  retrievedIds: ["x", "a", "b"],
  relevantIds: ["a", "b", "c"],
};
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
const record = (result, name = "retrieval") => ({
  name,
  reporter: "retrieval",
  status: "completed",
  durationMs: 1,
  result,
});
const report = (evaluations) => ({
  version: 1,
  startedAt: "now",
  durationMs: 0,
  errors: [],
  cases: [
    {
      id: "case",
      name: "case <unsafe>",
      attempt: 1,
      status: "failed",
      durationMs: 0,
      evaluations,
    },
  ],
});

test("retrieval scores known rankings at every cutoff and penalizes missed reference items", () => {
  assert.equal(exported, retrieval);
  const result = retrieval({ k: [5, 1, 3, 2] }).evaluate(input, context());
  assert.deepEqual(result.retrieval.k, [1, 2, 3, 5]);
  close(result.value.reciprocalRank, 0.5);
  close(result.value.averagePrecision, 7 / 18);
  const [one, two, three, five] = result.value.atK;
  assert.deepEqual(one, {
    k: 1,
    precision: 0,
    recall: 0,
    hitRate: 0,
    reciprocalRank: 0,
    averagePrecision: 0,
    ndcg: 0,
  });
  close(two.precision, 0.5);
  close(two.recall, 1 / 3);
  close(two.averagePrecision, 1 / 6);
  assert.equal(two.hitRate, 1);
  close(three.precision, 2 / 3);
  close(three.recall, 2 / 3);
  close(three.averagePrecision, 7 / 18);
  close(three.ndcg, (1 / Math.log2(3) + 0.5) / (1 + 1 / Math.log2(3) + 0.5));
  close(five.precision, 2 / 5);
  close(five.recall, 2 / 3);
  assert.match(result.explanation, /3 retrieved results; 3 known relevant/);
});

test("retrieval handles perfect, empty, irrelevant and late-hit rankings", () => {
  const check = retrieval({ k: [1, 3, Number.MAX_SAFE_INTEGER] });
  const perfect = check.evaluate(
    { ...input, retrievedIds: ["a", "b", "c"] },
    context(),
  ).value;
  assert.equal(perfect.averagePrecision, 1);
  assert.equal(perfect.reciprocalRank, 1);
  assert.equal(perfect.atK[1].ndcg, 1);
  for (const retrievedIds of [[], ["x", "y"]]) {
    const scores = check.evaluate({ ...input, retrievedIds }, context()).value;
    assert.equal(scores.averagePrecision, 0);
    assert.equal(scores.reciprocalRank, 0);
    for (const row of scores.atK)
      for (const key of Object.keys(row).filter((key) => key !== "k"))
        assert.equal(row[key], 0);
  }
  const late = retrieval({ k: [1] }).evaluate(
    { ...input, retrievedIds: ["x", "a"], relevantIds: ["a"] },
    context(),
  ).value;
  assert.equal(late.atK[0].hitRate, 0);
  assert.equal(late.reciprocalRank, 0.5);
  assert.equal(late.averagePrecision, 0.5);
});

test("retrieval preserves existing scalar scorer semantics", async () => {
  const fixtures = [
    input,
    { ...input, retrievedIds: [] },
    { ...input, retrievedIds: ["a", "c", "b"] },
  ];
  for (const row of fixtures) {
    for (const k of [1, 2, 5]) {
      const metrics = retrieval({ k: [k] }).evaluate(row, context()).value
        .atK[0];
      for (const [factory, key] of [
        [precisionAtK, "precision"],
        [recallAtK, "recall"],
        [reciprocalRank, "reciprocalRank"],
        [ndcg, "ndcg"],
      ]) {
        close(
          metrics[key],
          (await factory({ k }).evaluate(row, context())).value,
        );
      }
    }
  }
});

test("retrieval validates inputs, rejects duplicate rankings, and deduplicates references", () => {
  for (const k of [
    [],
    [0],
    [-1],
    [1.5],
    [NaN],
    [Infinity],
    [Number.MAX_SAFE_INTEGER + 1],
    [1, 1],
    ["1"],
    new Array(2),
    "bad",
  ])
    assert.throws(() => retrieval({ k }), /positive safe integers/);
  for (const name of ["", " ", 7])
    assert.throws(() => retrieval({ name }), /name/);
  for (const query of ["", " ", null])
    assert.throws(
      () => retrieval().evaluate({ ...input, query }, context()),
      /Query/,
    );
  for (const field of ["retrievedIds", "relevantIds"]) {
    for (const bad of [null, "bad", [""], [1], new Array(1)])
      assert.throws(
        () => retrieval().evaluate({ ...input, [field]: bad }, context()),
        /array of nonempty IDs/,
      );
  }
  assert.throws(
    () => retrieval().evaluate({ ...input, relevantIds: [] }, context()),
    /reference ID/,
  );
  assert.throws(
    () =>
      retrieval().evaluate({ ...input, retrievedIds: ["a", "a"] }, context()),
    /unique/,
  );
  const value = retrieval().evaluate(
    { ...input, relevantIds: ["a", "a"] },
    context(),
  );
  assert.deepEqual(value.retrieval.relevantIds, ["a"]);
  assert.deepEqual(value.retrieval.k, [1, 3, 5, 10]);
  const controller = new AbortController();
  controller.abort();
  assert.throws(
    () => retrieval().evaluate(input, { signal: controller.signal }),
    /abort/i,
  );
});

test("retrieval snapshots configuration, inputs and summaries", () => {
  const options = { name: "Search", k: [1, 3] };
  const check = retrieval(options);
  options.k.push(5);
  options.name = "changed";
  const data = structuredClone(input);
  const result = check.evaluate(data, context());
  data.retrievedIds.push("c");
  data.relevantIds.push("d");
  assert.equal(check.name, "Search");
  assert.deepEqual(result.retrieval.k, [1, 3]);
  assert.deepEqual(result.retrieval.retrievedIds, input.retrievedIds);
  const summary = check.summarize(report([record(result, "Search")]));
  summary.cases[0].retrievedIds.push("mutated");
  assert.deepEqual(result.retrieval.retrievedIds, input.retrievedIds);
  assert.deepEqual(summary.cases[0].missedRelevantIds, ["c"]);
});

test("retrieval summaries calculate MRR, MAP and per-cutoff means with equal query weights", () => {
  const check = retrieval({ k: [1, 3] });
  const results = [
    input,
    { ...input, retrievedIds: ["a", "b", "c"] },
    { ...input, retrievedIds: [] },
  ].map((row) => record(check.evaluate(row, context())));
  const data = report([
    { name: "retrieval", reporter: "retrieval", status: "error" },
    ...results,
    { reporter: "other", name: "ignored", status: "error" },
    { reporter: "retrieval", name: "broken", status: "error" },
  ]);
  const [summary, broken] = retrievalSummaries(data);
  assert.equal(summary.completed, 3);
  assert.equal(summary.errors, 1);
  assert.equal(summary.emptyResults, 1);
  close(summary.mrr, 0.5);
  close(summary.map, 25 / 54);
  close(summary.atK[0].hitRate, 1 / 3);
  close(summary.atK[1].hitRate, 2 / 3);
  close(summary.atK[1].recall, 5 / 9);
  close(summary.atK[1].map, 25 / 54);
  assert.equal(summary.cases[0].caseId, "case");
  assert.equal(summary.cases[0].query, input.query);
  assert.equal(broken.mrr, null);
  assert.equal(broken.map, null);
  assert.deepEqual(broken.atK, []);
  const empty = check.summarize(report([]));
  assert.equal(empty.completed, 0);
  assert.deepEqual(empty.k, [1, 3]);
  assert.equal(empty.atK[0].recall, null);
  assert.deepEqual(retrievalSummaries(report([])), []);
});

test("retrieval summaries reject mixed cutoffs and invalid persisted observations", () => {
  const one = retrieval({ k: [1] }).evaluate(input, context());
  const two = retrieval({ k: [2] }).evaluate(input, context());
  assert.throws(
    () => retrievalSummaries(report([record(one), record(two)])),
    /Conflicting/,
  );
  assert.throws(
    () => retrieval({ k: [2] }).summarize(report([record(one)])),
    /Conflicting/,
  );
  assert.equal(
    retrievalSummaries(report([record(one, "one"), record(two, "two")])).length,
    2,
  );
  for (const result of [undefined, {}])
    assert.throws(
      () => retrievalSummaries(report([record(result)])),
      /Missing retrieval details/,
    );
  assert.throws(
    () =>
      retrievalSummaries(report([record({ retrieval: { ...input, k: [0] } })])),
    /positive safe/,
  );
  assert.throws(
    () =>
      retrievalSummaries(
        report([
          record({ retrieval: { ...input, k: [1], retrievedIds: ["a", "a"] } }),
        ]),
      ),
    /unique/,
  );
  const forged = {
    ...one,
    value: { reciprocalRank: 999, averagePrecision: 999, atK: [] },
  };
  assert.equal(retrievalSummaries(report([record(forged)]))[0].mrr, 0.5);
});

test("retrieval has dedicated escaped HTML, console, JSON and focused report pages", async () => {
  const check = retrieval({ name: '<search "unsafe">', k: [1, 3] });
  const special = {
    query: '<script>alert("query")</script>',
    retrievedIds: ["<a>", "x"],
    relevantIds: ["<a>", "missing&"],
  };
  const data = report([
    record(check.evaluate(special, context()), check.name),
    record(
      check.evaluate({ ...special, retrievedIds: [] }, context()),
      check.name,
    ),
    record(
      check.evaluate(
        { ...special, retrievedIds: special.relevantIds },
        context(),
      ),
      check.name,
    ),
    { reporter: "retrieval", name: "error", status: "error" },
  ]);
  const summary = retrievalReporter.summarize(data);
  const html = htmlReport(data);
  assert.ok(html.includes("&#60;search &#34;unsafe&#34;&#62;"));
  assert.ok(html.includes("&#60;script&#62;alert(&#34;query&#34;)"));
  assert.ok(html.includes("missing&#38;"));
  assert.ok(html.includes("Not retrieved anywhere: None"));
  assert.ok(html.includes("No search results returned."));
  assert.ok(html.includes("Recall at 3"));
  assert.match(retrievalReporter.console(summary), /MRR .*MAP/);
  assert.match(retrievalReporter.console(summary), /@3 Precision/);
  assert.match(retrievalReporter.console(summary), /MRR N\/A/);
  const empty = check.summarize(report([]));
  assert.match(retrievalReporter.html([empty]), /N\/A/);
  assert.equal(
    JSON.parse(jsonReport(data)).summaries.retrieval[0].completed,
    3,
  );
  const dir = await mkdtemp(join(tmpdir(), "parafin-retrieval-"));
  try {
    const links = await writeEvaluatorReports(join(dir, "index.html"), data);
    assert.equal(links.length, 1);
    assert.equal(links[0].id, "retrieval");
    assert.match(
      await readFile(links[0].path, "utf8"),
      /Relevant IDs missing from top K/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("retrieval shares runner assertions and keeps empty rankings distinct from errors", async () => {
  resetRegistry();
  try {
    const check = retrieval({ k: [1] });
    it("empty", async ({ evaluate }) => {
      const result = await evaluate(check, { ...input, retrievedIds: [] });
      expect(result.value.atK[0].recall).toBe(1);
    });
    it("invalid reference", async ({ evaluate }) => {
      await evaluate(check, { ...input, relevantIds: [] });
    });
    const data = await run({ repeat: 2 });
    assert.deepEqual(
      data.cases.map((c) => c.status),
      ["failed", "failed", "error", "error"],
    );
    const summary = check.summarize(data);
    assert.equal(summary.completed, 2);
    assert.equal(summary.emptyResults, 2);
    assert.equal(summary.errors, 2);
    assert.equal(summary.map, 0);
  } finally {
    resetRegistry();
  }
});
