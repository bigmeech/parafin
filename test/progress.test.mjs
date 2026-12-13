import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import {
  it,
  beforeEach,
  afterEach,
  afterEval,
  run,
  resetRegistry,
} from "../dist/index.js";
import { consoleProgress } from "../dist/reporters.js";

test("sequential execution and progress include awaited hooks, repeat, skip and todo", async () => {
  resetRegistry();
  const order = [],
    events = [];
  let active = 0,
    maximum = 0;
  beforeEach(async () => {
    order.push("setup");
    await delay(1);
  });
  afterEach(async () => {
    await delay(1);
    order.push("teardown");
  });
  it.each([1, 2])("case %s", async (value) => {
    active++;
    maximum = Math.max(maximum, active);
    order.push(`start ${value}`);
    await delay(2);
    order.push(`end ${value}`);
    active--;
  });
  it.skip("skip", () => {});
  it.todo("todo");
  afterEval(() => {
    order.push("aggregate");
  });
  const result = await run({ repeat: 2 }, (event) => {
    events.push(event);
    if (event.type === "case:start") event.test.name = "mutated snapshot";
    if (event.type === "case:end" && event.test.status === "passed")
      assert.equal(order.at(-1), "teardown");
    if (event.type === "run:end") assert.equal(order.at(-1), "aggregate");
  });
  assert.equal(maximum, 1);
  assert.deepEqual(order.slice(0, 8), [
    "setup",
    "start 1",
    "end 1",
    "teardown",
    "setup",
    "start 1",
    "end 1",
    "teardown",
  ]);
  assert.equal(result.cases.length, 6);
  assert.ok(result.cases.every((c) => c.name !== "mutated snapshot"));
  assert.equal(events.length, 13);
  assert.deepEqual(
    events.map((e) => e.type),
    [
      ...Array.from({ length: 6 }, () => ["case:start", "case:end"]).flat(),
      "run:end",
    ],
  );
  assert.ok(events.every((e) => e.total === 6));
  assert.deepEqual(
    events.filter((e) => e.type === "case:end").map((e) => e.current),
    [1, 2, 3, 4, 5, 6],
  );
  resetRegistry();
});

test("progress renders start, finish and aggregate errors without terminal injection", async () => {
  resetRegistry();
  it("broken\x1b[2J", () => {
    throw Error("failure");
  });
  afterEval(() => {
    throw Error("aggregate failure");
  });
  const events = [];
  await run({}, (event) => events.push(event));
  assert.match(
    consoleProgress(events[0]),
    /\[1\/1\] RUNNING broken · attempt 1/,
  );
  assert.match(consoleProgress(events[1]), /ERROR broken.*ms/);
  assert.match(consoleProgress(events[2]), /FINISHED 1\/1 · 1 run errors/);
  assert.ok(!consoleProgress(events[0]).includes("\x1b"));
  resetRegistry();
});
