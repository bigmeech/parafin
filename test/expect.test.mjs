import { test } from "node:test";
import assert from "node:assert/strict";
import { expect, AssertionError } from "../dist/expect.js";
const rows = [
  ["toBe", 1, 1, 2],
  ["toEqual", { a: [1] }, { a: [1] }, { a: [2] }],
  ["toContain", "alphabet", "pha", "zzz"],
  ["toContain", [1, 2], 2, 3],
  ["toHaveLength", [1, 2], 2, 1],
  ["toHaveLength", "abc", 3, 1],
  ["toMatch", "hello", /ell/g, /xyz/],
  ["toBeGreaterThanOrEqual", 3, 3, 4],
  ["toBeLessThanOrEqual", 3, 3, 2],
];
for (const [method, actual, good, bad] of rows)
  test(`${method} supports positive, negated and double-negated assertions: ${JSON.stringify(actual)}`, () => {
    expect(actual)[method](good);
    expect(actual).not[method](bad);
    expect(actual).not.not[method](good);
    assert.throws(() => expect(actual)[method](bad), AssertionError);
    assert.throws(() => expect(actual).not[method](good), AssertionError);
  });
for (const [method, good, bad] of [
  ["toBeTruthy", 1, 0],
  ["toBeFalsy", false, true],
  ["toBeDefined", null, undefined],
])
  test(method, () => {
    expect(good)[method]();
    expect(bad).not[method]();
    assert.throws(() => expect(bad)[method](), AssertionError);
    assert.throws(() => expect(good).not[method](), AssertionError);
  });
test("Object.is and deep equality preserve value semantics", () => {
  expect(NaN).toBe(NaN);
  expect(-0).not.toBe(0);
  expect({ a: 1 }).not.toBe({ a: 1 });
  expect(new Set([1])).toEqual(new Set([1]));
});
test("unsupported inputs fail matchers instead of throwing incidental TypeErrors", () => {
  for (const value of [null, undefined, 42, {}]) {
    assert.throws(() => expect(value).toContain("x"), AssertionError);
    assert.throws(() => expect(value).toHaveLength(1), AssertionError);
    assert.throws(() => expect(value).toMatch(/x/), AssertionError);
  }
  expect({ length: 2 }).toHaveLength(2);
});
test("numeric checks reject invalid operands even under negation", () => {
  for (const value of [undefined, null, "2", NaN, Infinity, -Infinity]) {
    assert.throws(
      () => expect(value).not.toBeGreaterThanOrEqual(1),
      AssertionError,
    );
    assert.throws(() => expect(1).toBeLessThanOrEqual(value), AssertionError);
  }
});
test("regex assertions do not mutate caller regex state", () => {
  const r = /a/g;
  r.lastIndex = 1;
  expect("a").toMatch(r);
  expect("a").toMatch(r);
  assert.equal(r.lastIndex, 1);
});
