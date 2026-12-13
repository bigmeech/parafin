import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultEvaluatorReporters,
  valueReporter,
  jsonReport,
  htmlReport,
} from "../dist/reporters.js";
import { resetRegistry, it, run } from "../dist/index.js";
import { exactMatch, pairwise, rubric } from "../dist/evals/index.js";
const report = (evaluations) => ({
  version: 1,
  startedAt: "now",
  durationMs: 0,
  errors: [],
  cases: [
    {
      id: "one",
      name: "one",
      attempt: 1,
      status: "passed",
      durationMs: 0,
      evaluations,
    },
  ],
});

test("built-ins have distinct reporter identities and share one runner", async () => {
  assert.equal(new Set(defaultEvaluatorReporters.map((r) => r.id)).size, 12);
  resetRegistry();
  it("mixed", async ({ evaluate }) => {
    await evaluate(exactMatch(), { actual: 1, expected: 1 });
    await evaluate(
      pairwise({ name: "same", judge: async () => ({ value: "tie" }) }),
      {},
    );
    await evaluate(
      rubric({ name: "same", judge: async () => ({ value: 0.75 }) }),
      {},
    );
  });
  const result = await run();
  const saved = JSON.parse(jsonReport(result));
  assert.equal(saved.summaries["exact-match"][0].outcomes.true, 1);
  assert.equal(saved.summaries.pairwise[0].outcomes.tie, 1);
  assert.equal(saved.summaries.rubric[0].mean, 0.75);
  assert.equal(saved.summaries.rubric[0].completed, 1);
  assert.deepEqual(saved.classification, []);
  resetRegistry();
});

test("value reporters separate errors, numeric scores and outcome counts safely", () => {
  const plugin = valueReporter("custom");
  const entry = (value) => ({
    reporter: "custom",
    name: "<task>",
    status: "completed",
    result: { value },
  });
  const input = report([
    entry(0.2),
    entry(0.8),
    entry("</script>"),
    entry("</script>"),
    entry(NaN),
    { reporter: "custom", name: "<task>", status: "completed" },
    { reporter: "custom", name: "<task>", status: "error" },
    { reporter: "custom", name: "empty", status: "error" },
    { reporter: "other", name: "ignored", status: "error" },
  ]);
  const summary = plugin.summarize(input);
  assert.equal(summary[0].mean, 0.5);
  assert.equal(summary[0].completed, 6);
  assert.equal(summary[0].errors, 1);
  assert.equal(summary[0].outcomes["</script>"], 2);
  assert.equal(summary[1].mean, null);
  const html = htmlReport(input, "Custom", [plugin]);
  assert.ok(html.includes("&#60;task&#62;"));
  assert.ok(html.includes("&#60;/script&#62;"));
  assert.ok(html.includes("Mean score: 0.5000"));
  assert.ok(html.includes("Mean score: N/A"));
  const saved = JSON.parse(jsonReport(input, [plugin]));
  assert.equal(saved.summaries.custom[0].mean, 0.5);
  assert.throws(
    () => jsonReport(input, [plugin, plugin]),
    /Duplicate reporter/,
  );
});

test("composed HTML has valid browser code and custom reporter sections", () => {
  const plugin = {
    id: "custom",
    summarize: () => ({ count: 42 }),
    html: (data) => `<section>Custom ${data.count}</section>`,
    script: "document.title = 'Custom';",
  };
  const html = htmlReport(report([]), "Test", [
    ...defaultEvaluatorReporters,
    plugin,
  ]);
  assert.ok(html.includes("Custom 42"));
  const script = html.match(/<\/script><script>(.*?)<\/script>/s)[1];
  assert.doesNotThrow(() => new Function(script));
  assert.ok(script.includes("const matrices = summaries.classification"));
});

test("writes separate evaluator HTML files with safe names and filtered observations", async () => {
  const { mkdtemp, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { writeEvaluatorReports } = await import("../dist/reporters.js");
  const dir = await mkdtemp(join(tmpdir(), "parafin-evaluator-links-"));
  try {
    const input = report([
      {
        reporter: "exact-match",
        name: "exact",
        status: "completed",
        result: { value: true },
      },
      {
        reporter: "rubric",
        name: "quality",
        status: "error",
        error: "judge offline",
      },
    ]);
    const links = await writeEvaluatorReports(join(dir, "index.html"), input);
    assert.deepEqual(
      links.map((link) => link.id),
      ["exact-match", "rubric"],
    );
    for (const link of links) {
      const html = await readFile(link.path, "utf8");
      const data = JSON.parse(
        html.match(
          /<script type="application\/json" id="data">(.*?)<\/script>/s,
        )[1],
      );
      assert.ok(
        data.report.cases.every((c) =>
          c.evaluations.every((e) => e.reporter === link.id),
        ),
      );
    }
    const custom = valueReporter("../custom");
    const [link] = await writeEvaluatorReports(
      join(dir, "other.html"),
      report([
        {
          reporter: "../custom",
          name: "custom",
          status: "completed",
          result: { value: 1 },
        },
      ]),
      [custom],
    );
    assert.ok(
      link.path.endsWith("other-evaluators/evaluator-..%2Fcustom.html"),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
