import { isDeepStrictEqual } from "node:util";
export class AssertionError extends Error {
  override name = "AssertionError";
}
export interface Matchers {
  readonly not: Matchers;
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toBeDefined(): void;
  toContain(expected: unknown): void;
  toHaveLength(expected: number): void;
  toMatch(pattern: RegExp): void;
  toBeGreaterThanOrEqual(expected: number): void;
  toBeLessThanOrEqual(expected: number): void;
}
export function expect<T>(actual: T): Matchers {
  const build = (negate: boolean): Matchers => {
    const check = (condition: boolean, message: string) => {
      if (negate ? condition : !condition)
        throw new AssertionError(`${negate ? "Not: " : ""}${message}`);
    };
    const numeric = (
      expected: number,
      predicate: (a: number, b: number) => boolean,
    ) => {
      if (
        typeof actual !== "number" ||
        !Number.isFinite(actual) ||
        !Number.isFinite(expected)
      ) {
        throw new AssertionError(
          "Expected finite numeric values (metric may be undefined)",
        );
      }
      check(
        predicate(actual, expected),
        `Expected ${actual} to satisfy comparison with ${expected}`,
      );
    };
    return {
      get not() {
        return build(!negate);
      },
      toBe(expected: unknown) {
        check(
          Object.is(actual, expected),
          `Expected ${String(actual)} to be ${String(expected)}`,
        );
      },
      toEqual(expected: unknown) {
        check(
          isDeepStrictEqual(actual, expected),
          "Values are not deeply equal",
        );
      },
      toBeTruthy() {
        check(Boolean(actual), "Expected a truthy value");
      },
      toBeFalsy() {
        check(!actual, "Expected a falsy value");
      },
      toBeDefined() {
        check(actual !== undefined, "Expected a defined value");
      },
      toContain(expected: unknown) {
        check(
          typeof actual === "string"
            ? actual.includes(String(expected))
            : Array.isArray(actual) && actual.includes(expected),
          `Expected value to contain ${String(expected)}`,
        );
      },
      toHaveLength(expected: number) {
        check(
          actual != null && typeof actual === "object" && "length" in actual
            ? actual.length === expected
            : typeof actual === "string" && actual.length === expected,
          `Expected length ${expected}`,
        );
      },
      toMatch(pattern: RegExp) {
        const copy = new RegExp(pattern.source, pattern.flags);
        check(
          typeof actual === "string" && copy.test(actual),
          `Expected text to match ${pattern}`,
        );
      },
      toBeGreaterThanOrEqual(expected: number) {
        numeric(expected, (a, b) => a >= b);
      },
      toBeLessThanOrEqual(expected: number) {
        numeric(expected, (a, b) => a <= b);
      },
    };
  };
  return build(false);
}
