import { test as nodeTest, beforeEach as reset } from "node:test";
import assert from "node:assert/strict";
import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  run,
  resetRegistry,
  confusionMatrices,
} from "../dist/index.js";
import {
  classification,
  recallAtK,
  precisionAtK,
  reciprocalRank,
  ndcg,
  rubric,
  exactMatch,
} from "../dist/evals/index.js";
import { htmlReport } from "../dist/reporters.js";
import { spawnSync } from "node:child_process";
reset(() => resetRegistry());
nodeTest("records all matrix cells even when assertions fail", async () => {
  const evaluator = classification({ labels: ["yes", "no"], positive: "yes" });
  it.each([
    { expected: "yes", predicted: "yes" },
    { expected: "yes", predicted: "no" },
    { expected: "no", predicted: "yes" },
    { expected: "no", predicted: "no" },
  ])("case $#", async (row, { evaluate }) =>
    expect((await evaluate(evaluator, row)).value).toBe(true),
  );
  const report = await run();
  const matrix = confusionMatrices(report)[0];
  assert.deepEqual(matrix.counts, [
    [1, 1],
    [1, 1],
  ]);
  assert.equal(matrix.accuracy, 0.5);
  assert.equal(matrix.perClass[0].precision, 0.5);
  assert.equal(matrix.perClass[0].recall, 0.5);
  assert.equal(report.cases.filter((c) => c.status === "failed").length, 2);
});
nodeTest("nested hooks, repeated attempts, skip and todo", async () => {
  const calls = [];
  beforeAll(() => {
    calls.push("root-before");
  });
  afterAll(() => {
    calls.push("root-after");
  });
  describe("outer", () => {
    beforeEach(() => {
      calls.push("before");
    });
    afterEach(() => {
      calls.push("after");
    });
    it("works", () => {
      calls.push("test");
    });
    it.skip("skips", () => {
      throw Error("never");
    });
    it.todo("future");
  });
  const report = await run({ repeat: 2 });
  assert.deepEqual(calls, [
    "root-before",
    "before",
    "test",
    "after",
    "before",
    "test",
    "after",
    "root-after",
  ]);
  assert.equal(report.cases.length, 4);
});
nodeTest("evaluator errors stay errors even if caught by test", async () => {
  it("error", async ({ evaluate }) => {
    try {
      await evaluate(
        rubric({ name: "bad", judge: async () => ({ value: NaN }) }),
        {},
      );
    } catch {
      // Deliberately swallow the exception to verify the runner retains it.
    }
  });
  const report = await run();
  assert.equal(report.cases[0].status, "error");
  assert.equal(report.cases[0].evaluations[0].status, "error");
  assert.equal(confusionMatrices(report).length, 0);
});
nodeTest(
  "timeout aborts signal and late evaluations cannot mutate report",
  async () => {
    let signal;
    it("slow", async (ctx) => {
      signal = ctx.signal;
      await ctx.evaluate(
        {
          name: "slow",
          evaluate: () =>
            new Promise((resolve) =>
              setTimeout(() => resolve({ value: 1 }), 40),
            ),
        },
        null,
      );
    });
    const report = await run({ timeout: 5 });
    assert.equal(report.cases[0].status, "error");
    assert.equal(signal.aborted, true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(report.cases[0].evaluations.length, 0);
  },
);
nodeTest("focus, grep and zero-match protection", async () => {
  it("excluded", () => {
    throw Error("never");
  });
  it.only("focused", () => {});
  assert.equal((await run({ allowOnly: false })).errors.length, 1);
  const report = await run({ allowOnly: true });
  assert.deepEqual(
    report.cases.map((c) => c.status),
    ["skipped", "passed"],
  );
  assert.deepEqual((await run({ grep: "missing", allowOnly: true })).errors, [
    "No tests matched",
  ]);
});
nodeTest(
  "setup failure does not run body, teardown errors fail run",
  async () => {
    beforeAll(() => {
      throw Error("setup");
    });
    afterAll(() => {
      throw Error("cleanup");
    });
    it("body", () => {
      throw Error("must not run");
    });
    const report = await run();
    assert.match(report.cases[0].error, /setup/);
    assert.match(report.errors[0], /cleanup/);
  },
);
nodeTest("retrieval formulas and invalid reference protection", async () => {
  const input = { retrievedIds: ["x", "a", "b"], relevantIds: ["a", "b"] };
  const ctx = { signal: new AbortController().signal };
  assert.equal((await recallAtK({ k: 3 }).evaluate(input, ctx)).value, 1);
  assert.equal(
    (await precisionAtK({ k: 3 }).evaluate(input, ctx)).value,
    2 / 3,
  );
  assert.equal(
    (await reciprocalRank({ k: 3 }).evaluate(input, ctx)).value,
    0.5,
  );
  const score = (await ndcg({ k: 3 }).evaluate(input, ctx)).value;
  assert.ok(score > 0 && score < 1);
  assert.throws(() => recallAtK({ k: 0 }));
  assert.throws(() =>
    recallAtK({ k: 1 }).evaluate({ retrievedIds: [], relevantIds: [] }, ctx),
  );
});
nodeTest(
  "undefined precision remains null; numeric assertions reject undefined",
  async () => {
    const evaluator = classification({ labels: ["answer", "abstain"] });
    it("case", async ({ evaluate }) => {
      await evaluate(evaluator, { expected: "answer", predicted: "abstain" });
    });
    const matrix = confusionMatrices(await run())[0];
    assert.equal(matrix.perClass[0].precision, null);
    assert.throws(() => expect(undefined).toBeGreaterThanOrEqual(0.5));
  },
);
nodeTest(
  "safe standalone HTML embeds escaped data and clickable matrix controls",
  async () => {
    it("</script><img src=x onerror=alert(1)>", async ({ evaluate }) => {
      await evaluate(exactMatch(), { expected: 1, actual: 1 });
    });
    const html = htmlReport(await run(), "<unsafe>");
    assert.ok(!html.includes("</script><img"));
    assert.ok(html.includes("&lt;unsafe&gt;"));
    assert.ok(html.includes("\\u003c/script>"));
    assert.ok(html.includes("renderCases"));
    assert.ok(!html.includes("<script src="));
  },
);
nodeTest(
  "CLI loads TypeScript examples, emits reports, returns failure for demo regressions",
  () => {
    const result = spawnSync(
      process.execPath,
      ["dist/cli.js", "run", "examples/demo.eval.ts"],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /unsupported-answer/);
    assert.match(result.stdout, /5\/8 passed/);
  },
);
