import { test as unit, beforeEach as reset } from "node:test";
import assert from "node:assert/strict";
import * as p from "../dist/index.js";
reset(() => p.resetRegistry());
unit("dataset labels, suite datasets and metadata", async () => {
  p.setTestFile("sample.eval.ts");
  p.describe.each(["A", "B"])("suite %s", () => {
    p.it.each([{ id: "first" }, {}])("$id-$#-$missing", () => {});
  });
  const r = await p.run();
  assert.deepEqual(
    r.cases.map((c) => c.name),
    [
      "suite A > first-0-$missing",
      "suite A > $id-1-$missing",
      "suite B > first-0-$missing",
      "suite B > $id-1-$missing",
    ],
  );
  assert.ok(r.cases.every((c) => c.file === "sample.eval.ts"));
});
unit(
  "suite skip suppresses hooks; suite only selects descendants",
  async () => {
    p.describe.skip("skip", () => {
      p.beforeAll(() => {
        throw Error("never");
      });
      p.it("child", () => {});
    });
    p.describe.only("focused", () => p.it("child", () => {}));
    assert.deepEqual(
      (await p.run({ allowOnly: true })).cases.map((c) => c.status),
      ["skipped", "passed"],
    );
  },
);
unit("registration rejects missing functions and asynchronous describe", () => {
  assert.throws(() => p.it("missing"), /Missing test function/);
  assert.throws(() => p.describe("async", async () => {}), /synchronous/);
  p.it("root", () => {});
});
unit("invalid runner options are rejected", async () => {
  for (const config of [
    { timeout: 0 },
    { timeout: NaN },
    { timeout: Infinity },
    { repeat: 0 },
    { repeat: 1.5 },
    { repeat: Infinity },
  ])
    await assert.rejects(p.run(config), /must be/);
});
unit("non-Error and undefined throws are recorded", async () => {
  p.it("string", () => {
    throw "failure";
  });
  p.describe("setup", () => {
    p.beforeAll(() => {
      throw undefined;
    });
    p.it("blocked", () => {
      throw Error("body must not run");
    });
    p.it("also blocked", () => {});
  });
  const r = await p.run();
  assert.equal(r.cases[0].error, "failure");
  assert.match(r.cases[1].error, /undefined/);
  assert.equal(r.cases[2].status, "error");
});
unit(
  "beforeEach failures run cleanup and preserve cleanup failures",
  async () => {
    let cleaned = 0;
    p.beforeEach(() => {
      throw Error("setup");
    });
    p.afterEach(() => {
      cleaned++;
      throw Error("cleanup");
    });
    p.it("case", () => {});
    const r = await p.run();
    assert.equal(cleaned, 1);
    assert.match(r.cases[0].error, /setup/);
    assert.match(r.cases[0].error, /afterEach.*cleanup/);
  },
);
unit("successful hooks and afterAll error ordering", async () => {
  const calls = [];
  p.beforeAll(() => {
    calls.push("root start");
  });
  p.afterAll(() => {
    calls.push("root end");
  });
  p.describe("inner", () => {
    p.beforeAll(() => {
      calls.push("inner start");
    });
    p.afterAll(() => {
      calls.push("inner end");
    });
    p.it("case", () => {
      calls.push("body");
    });
  });
  await p.run();
  assert.deepEqual(calls, [
    "root start",
    "inner start",
    "body",
    "inner end",
    "root end",
  ]);
});
unit("malformed evaluator result is execution error", async () => {
  p.it("bad", async ({ evaluate }) => {
    await evaluate({ name: "bad", evaluate: () => null }, {});
  });
  const r = await p.run();
  assert.equal(r.cases[0].status, "error");
  assert.match(r.cases[0].error, /containing value/);
});
unit("unawaited evaluations are collected before completion", async () => {
  p.it("unawaited", ({ evaluate }) => {
    void evaluate(
      {
        name: "delayed",
        evaluate: async () => {
          await new Promise((r) => setTimeout(r, 5));
          return { value: 7 };
        },
      },
      {},
    );
  });
  const r = await p.run();
  assert.equal(r.cases[0].evaluations[0].result.value, 7);
});
unit("expired contexts reject further evaluations", async () => {
  let context;
  p.it("capture", (ctx) => {
    context = ctx;
  });
  await p.run();
  await assert.rejects(
    context.evaluate({ name: "x", evaluate: () => ({ value: true }) }, {}),
    /expired/,
  );
});
unit("reset removes prior tests and hooks", async () => {
  p.beforeAll(() => {
    throw Error("old");
  });
  p.it("old", () => {});
  p.resetRegistry();
  p.test("new", () => {});
  const r = await p.run();
  assert.equal(r.cases.length, 1);
  assert.equal(r.cases[0].status, "passed");
});
