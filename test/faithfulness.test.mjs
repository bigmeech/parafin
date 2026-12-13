import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  faithfulness,
  faithfulnessSummaries,
} from "../dist/evals/faithfulness.js";
import { faithfulness as exported } from "../dist/evals/index.js";
import {
  faithfulnessReporter,
  htmlReport,
  jsonReport,
  writeEvaluatorReports,
} from "../dist/reporters.js";
import { it, run, resetRegistry, expect } from "../dist/index.js";
const input = {
  answer: "The office opens at nine and closes at five.",
  sources: [
    { id: "handbook", text: "Opening time: 09:00. Closing time: 16:00." },
  ],
};
const claim = (verdict = "supported", text = "Opens at nine") => ({
  text,
  verdict,
  explanation: "Compared with the handbook.",
  sourceIds: verdict === "unsupported" ? [] : ["handbook"],
});
const context = () => ({ signal: new AbortController().signal });
const evaluator = (claims) => faithfulness({ judge: async () => ({ claims }) });
const report = (evaluations) => ({
  version: 1,
  startedAt: "now",
  durationMs: 0,
  errors: [],
  cases: [
    {
      id: "case",
      name: "answer <script>",
      attempt: 1,
      status: "failed",
      durationMs: 0,
      evaluations,
    },
  ],
});
const record = (result, name = "faithfulness") => ({
  reporter: "faithfulness",
  name,
  status: "completed",
  durationMs: 1,
  result,
});

test("faithfulness calculates claim scores, preserves details, and forwards cancellation", async () => {
  assert.equal(exported, faithfulness);
  const claims = [
    claim(),
    claim("unsupported", "Free lunch"),
    claim("contradicted", "Closes at five"),
  ];
  const ctx = context();
  const options = {
    name: "Handbook",
    judge: async (received, receivedContext) => {
      assert.deepEqual(received, input);
      assert.notEqual(received.sources, input.sources);
      assert.equal(receivedContext.signal, ctx.signal);
      return { claims };
    },
  };
  const check = faithfulness(options);
  options.name = "changed";
  options.judge = () => {
    throw new Error("must not be called");
  };
  const result = await check.evaluate(input, ctx);
  assert.equal(check.name, "Handbook");
  assert.equal(result.value, 1 / 3);
  assert.deepEqual(result.measurements, {
    claims: 3,
    supported: 1,
    unsupported: 1,
    contradicted: 1,
  });
  assert.match(result.explanation, /1 of 3/);
  claims[0].sourceIds.push("mutated");
  assert.deepEqual(result.faithfulness.claims[0].sourceIds, ["handbook"]);
  const noEvidence = await evaluator([claim("unsupported")]).evaluate(
    { answer: "A claim", sources: [] },
    context(),
  );
  assert.equal(noEvidence.value, 0);
  assert.equal(
    (await evaluator([claim()]).evaluate(input, context())).value,
    1,
  );
});

test("faithfulness rejects invalid options, answers and source lists before judging", async () => {
  for (const name of ["", "  ", 5])
    assert.throws(
      () => faithfulness({ name, judge: async () => ({ claims: [] }) }),
      /name/,
    );
  assert.throws(() => faithfulness({}), /judge/);
  const check = faithfulness({
    judge: async () => {
      throw Error("should not reach judge");
    },
  });
  for (const answer of ["", " ", null])
    await assert.rejects(
      check.evaluate({ ...input, answer }, context()),
      /Answer/,
    );
  for (const sources of [null, {}, "text"])
    await assert.rejects(
      check.evaluate({ ...input, sources }, context()),
      /array/,
    );
  for (const source of [
    null,
    { id: "", text: "text" },
    { id: "id", text: " " },
  ])
    await assert.rejects(
      check.evaluate({ ...input, sources: [source] }, context()),
      /Sources require/,
    );
  await assert.rejects(
    check.evaluate(
      { ...input, sources: [input.sources[0], input.sources[0]] },
      context(),
    ),
    /unique/,
  );
});

test("faithfulness rejects malformed judge output and missing or invented references", async () => {
  for (const result of [null, {}, { claims: [] }, { claims: "bad" }]) {
    await assert.rejects(
      faithfulness({ judge: async () => result }).evaluate(input, context()),
      /at least one claim/,
    );
  }
  for (const invalid of [
    null,
    { ...claim(), text: " " },
    { ...claim(), explanation: "" },
  ])
    await assert.rejects(
      evaluator([invalid]).evaluate(input, context()),
      /text and explanation/,
    );
  await assert.rejects(
    evaluator([{ ...claim(), verdict: "maybe" }]).evaluate(input, context()),
    /verdict/,
  );
  for (const sourceIds of [null, ["invented"], ["handbook", "handbook"]])
    await assert.rejects(
      evaluator([{ ...claim(), sourceIds }]).evaluate(input, context()),
      /source IDs/,
    );
  for (const verdict of ["supported", "contradicted"])
    await assert.rejects(
      evaluator([{ ...claim(verdict), sourceIds: [] }]).evaluate(
        input,
        context(),
      ),
      /require source IDs/,
    );
});

test("faithfulness propagates judge failures and rejects pre-aborted and late results", async () => {
  await assert.rejects(
    faithfulness({
      judge: async () => {
        throw Error("Provider unavailable");
      },
    }).evaluate(input, context()),
    /Provider unavailable/,
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    evaluator([claim()]).evaluate(input, { signal: controller.signal }),
    /abort/i,
  );
  const late = new AbortController();
  const check = faithfulness({
    judge: async () => {
      late.abort();
      return { claims: [claim()] };
    },
  });
  await assert.rejects(
    check.evaluate(input, { signal: late.signal }),
    /abort/i,
  );
});

test("faithfulness summaries distinguish answer means, claim totals, errors and names", async () => {
  const first = await evaluator([claim()]).evaluate(input, context());
  const second = await evaluator([
    claim(),
    claim("unsupported"),
    claim("contradicted"),
  ]).evaluate(input, context());
  const data = report([
    { reporter: "other", name: "ignored", status: "error" },
    record(first),
    record(second),
    { reporter: "faithfulness", name: "faithfulness", status: "error" },
    { reporter: "faithfulness", name: "errors only", status: "error" },
  ]);
  const [summary, errors] = faithfulnessSummaries(data);
  assert.equal(summary.completed, 2);
  assert.equal(summary.errors, 1);
  assert.equal(summary.claims, 4);
  assert.equal(summary.mean, (1 + 1 / 3) / 2);
  assert.equal(summary.claimSupport, 0.5);
  assert.equal(summary.unsupported, 1);
  assert.equal(summary.contradicted, 1);
  assert.equal(errors.mean, null);
  assert.equal(errors.claimSupport, null);
  assert.equal(summary.cases[0].caseId, "case");
  summary.cases[0].claims[0].text = "changed";
  assert.equal(first.faithfulness.claims[0].text, "Opens at nine");
  assert.equal(evaluator([]).summarize(data).completed, 2);
  assert.equal(
    faithfulness({
      name: "unused",
      judge: async () => ({ claims: [] }),
    }).summarize(data).mean,
    null,
  );
  assert.deepEqual(faithfulnessSummaries(report([])), []);
  for (const result of [undefined, {}, { faithfulness: { claims: [] } }])
    assert.throws(
      () => faithfulnessSummaries(report([record(result)])),
      /Missing faithfulness claims/,
    );
});

test("faithfulness owns escaped HTML, console summaries and focused report pages", async () => {
  const result = await evaluator([
    {
      ...claim(),
      text: '<script>alert("claim")</script>',
      explanation: "<unsafe>",
    },
  ]).evaluate(input, context());
  const data = report([
    record(result, "<task>"),
    { reporter: "faithfulness", name: "errors only", status: "error" },
  ]);
  const summary = faithfulnessReporter.summarize(data);
  const html = htmlReport(data);
  assert.ok(html.includes("&#60;task&#62;"));
  assert.ok(html.includes("&#60;script&#62;alert(&#34;claim&#34;)"));
  assert.ok(html.includes("&#60;unsafe&#62;"));
  assert.ok(html.includes("N/A"));
  assert.match(faithfulnessReporter.console(summary), /Mean support 100.0%/);
  assert.match(faithfulnessReporter.console(summary), /Mean support N\/A/);
  assert.equal(
    JSON.parse(jsonReport(data)).summaries.faithfulness[0].supported,
    1,
  );
  const dir = await mkdtemp(join(tmpdir(), "parafin-faithfulness-"));
  try {
    const links = await writeEvaluatorReports(join(dir, "index.html"), data);
    assert.equal(links.length, 1);
    assert.equal(links[0].id, "faithfulness");
    assert.match(await readFile(links[0].path, "utf8"), /Average answer score/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("faithfulness uses the shared runner, records failed assertions and judge errors", async () => {
  resetRegistry();
  try {
    it("unsupported", async ({ evaluate }) => {
      const result = await evaluate(evaluator([claim("unsupported")]), input);
      expect(result.value).toBe(1);
    });
    it("broken judge", async ({ evaluate }) => {
      await evaluate(evaluator([]), input);
    });
    const data = await run();
    assert.deepEqual(
      data.cases.map((c) => c.status),
      ["failed", "error"],
    );
    const summary = evaluator([]).summarize(data);
    assert.equal(summary.completed, 1);
    assert.equal(summary.errors, 1);
    assert.equal(summary.mean, 0);
  } finally {
    resetRegistry();
  }
});
