import { test } from "node:test";
import assert from "node:assert/strict";
import * as ev from "../dist/evals/index.js";
import { defineConfig, defineEvaluator } from "../dist/index.js";
const ctx = { signal: new AbortController().signal };
test("config and custom evaluators preserve identity", () => {
  const config = { repeat: 2 };
  assert.equal(defineConfig(config), config);
  const custom = { name: "x", evaluate: () => ({ value: 1 }) };
  assert.equal(defineEvaluator(custom), custom);
});
test("exact matches include structural mismatches", () => {
  assert.equal(
    ev.exactMatch().evaluate({ actual: { x: 1 }, expected: { x: 1 } }, ctx)
      .value,
    true,
  );
  assert.equal(
    ev.exactMatch().evaluate({ actual: 1, expected: "1" }, ctx).value,
    false,
  );
});
test("literal facts score complete, partial and absent references", () => {
  const e = ev.containsFacts();
  assert.equal(
    e.evaluate({ answer: "one two", facts: ["one", "two"] }, ctx).value,
    1,
  );
  assert.deepEqual(e.evaluate({ answer: "one", facts: ["one", "two"] }, ctx), {
    value: 0.5,
    explanation: "Missing: two",
  });
  assert.equal(e.evaluate({ answer: "none", facts: ["two"] }, ctx).value, 0);
  assert.throws(() => e.evaluate({ answer: "", facts: [] }, ctx));
});
test("classification validates definitions, inputs and copies labels", () => {
  for (const labels of [[], ["a"], ["a", "a"]])
    assert.throws(() => ev.classification({ labels }));
  assert.throws(() => ev.classification({ labels: ["a", "b"], positive: "c" }));
  const labels = ["a", "b"];
  const e = ev.classification({ labels, name: "task", positive: "a" });
  labels.push("c");
  assert.equal(e.name, "task");
  assert.equal(e.evaluate({ expected: "a", predicted: "b" }, ctx).value, false);
  assert.throws(() => e.evaluate({ expected: "c", predicted: "a" }, ctx));
  assert.throws(() => e.evaluate({ expected: "a", predicted: "c" }, ctx));
});
for (const factory of [
  ev.precisionAtK,
  ev.recallAtK,
  ev.reciprocalRank,
  ev.ndcg,
]) {
  test(`${factory.name}: invalid k, duplicate IDs, empty references, no hits`, () => {
    for (const k of [0, -1, 1.5, NaN, Infinity])
      assert.throws(() => factory({ k }));
    const e = factory({ k: 3 });
    assert.throws(() =>
      e.evaluate({ retrievedIds: ["a", "a"], relevantIds: ["a"] }, ctx),
    );
    assert.throws(() => e.evaluate({ retrievedIds: [], relevantIds: [] }, ctx));
    assert.equal(
      e.evaluate({ retrievedIds: [], relevantIds: ["a"] }, ctx).value,
      0,
    );
    assert.equal(
      e.evaluate({ retrievedIds: ["x"], relevantIds: ["a"] }, ctx).value,
      0,
    );
  });
}
test("retrieval independently calculated scores and truncation", () => {
  const input = {
    retrievedIds: ["x", "a", "b", "c"],
    relevantIds: ["a", "b", "c", "c"],
  };
  assert.equal(ev.precisionAtK({ k: 2 }).evaluate(input, ctx).value, 0.5);
  assert.equal(ev.recallAtK({ k: 2 }).evaluate(input, ctx).value, 1 / 3);
  assert.equal(ev.reciprocalRank({ k: 2 }).evaluate(input, ctx).value, 0.5);
  const expected = 1 / Math.log2(3) / (1 + 1 / Math.log2(3));
  assert.ok(
    Math.abs(ev.ndcg({ k: 2 }).evaluate(input, ctx).value - expected) < 1e-12,
  );
  assert.equal(
    ev.ndcg({ k: 3 }).evaluate({ retrievedIds: ["a"], relevantIds: ["a"] }, ctx)
      .value,
    1,
  );
  assert.equal(
    ev
      .precisionAtK({ k: 3 })
      .evaluate({ retrievedIds: ["a"], relevantIds: ["a"] }, ctx).value,
    1 / 3,
  );
});
test("schema checks and exceptions retain caller semantics", () => {
  const e = ev.schema((x) => typeof x === "string");
  assert.equal(e.evaluate("ok", ctx).value, true);
  assert.equal(e.evaluate(1, ctx).value, false);
  assert.throws(
    () =>
      ev
        .schema(() => {
          throw Error("schema failure");
        })
        .evaluate({}, ctx),
    /schema failure/,
  );
});
test("citations check membership but do not require presence", () => {
  const e = ev.citationValidity();
  for (const [citations, value] of [
    [[], true],
    [[{ sourceId: "a" }], true],
    [[{ sourceId: "b" }], false],
  ])
    assert.equal(
      e.evaluate({ citations, allowedSourceIds: ["a"] }, ctx).value,
      value,
    );
});
test("rubric forwards input, cancellation and explanation", async () => {
  let received;
  const e = ev.rubric({
    name: "judge",
    judge: async (input, context) => {
      received = [input, context];
      return { value: 1, explanation: "supported" };
    },
  });
  assert.deepEqual(await e.evaluate("input", ctx), {
    value: 1,
    explanation: "supported",
  });
  assert.deepEqual(received, ["input", ctx]);
});
for (const value of [-0.1, 1.1, NaN, Infinity, undefined, "1"])
  test(`rubric rejects ${String(value)}`, async () => {
    await assert.rejects(
      ev
        .rubric({ name: "bad", judge: async () => ({ value }) })
        .evaluate({}, ctx),
      /finite number/,
    );
  });
test("judge errors propagate", async () => {
  for (const factory of [ev.rubric, ev.pairwise])
    await assert.rejects(
      factory({
        name: "broken",
        judge: async () => {
          throw Error("provider unavailable");
        },
      }).evaluate({}, ctx),
      /provider unavailable/,
    );
});
for (const value of ["a", "b", "tie"])
  test(`pairwise accepts ${value}`, async () => {
    assert.deepEqual(
      await ev
        .pairwise({ name: "choice", judge: async () => ({ value }) })
        .evaluate({}, ctx),
      { value },
    );
  });
test("pairwise rejects unknown decisions", async () => {
  await assert.rejects(
    ev
      .pairwise({ name: "choice", judge: async () => ({ value: "both" }) })
      .evaluate({}, ctx),
    /Expected a, b, or tie/,
  );
});
