import { AssertionError } from "./expect.js";
import type {
  CaseResult,
  ProgressEvent,
  Config,
  RunReport,
  TestContext,
  TestFunction,
} from "./types.js";
type Mode = "normal" | "skip" | "only" | "todo";
interface Suite {
  name: string;
  mode: Mode;
  parent?: Suite;
  beforeAll: TestFunction[];
  afterAll: TestFunction[];
  beforeEach: TestFunction[];
  afterEach: TestFunction[];
}
interface Test {
  name: string;
  mode: Mode;
  fn?: TestFunction;
  suite: Suite;
  file?: string;
}
const root: Suite = {
  name: "",
  mode: "normal",
  beforeAll: [],
  afterAll: [],
  beforeEach: [],
  afterEach: [],
};
let current = root;
let file: string | undefined;
const tests: Test[] = [];
const aggregateHooks: Array<{
  suite: Suite;
  fn: (context: {
    report: RunReport;
    signal: AbortSignal;
  }) => void | Promise<void>;
}> = [];
/** Runs after cases and teardown, with only results from its declaring suite. */
export function afterEval(
  fn: (context: {
    report: RunReport;
    signal: AbortSignal;
  }) => void | Promise<void>,
): void {
  aggregateHooks.push({ suite: current, fn });
}
const errorText = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);
export function resetRegistry() {
  tests.length = 0;
  aggregateHooks.length = 0;
  for (const key of [
    "beforeAll",
    "afterAll",
    "beforeEach",
    "afterEach",
  ] as const)
    root[key] = [];
  current = root;
  file = undefined;
}
export function setTestFile(value?: string) {
  file = value;
}
function title(template: string, row: unknown, index: number) {
  return template
    .replace(/\$#/g, String(index))
    .replace(/\$([\w]+)/g, (match, key: string) =>
      row && typeof row === "object" && key in row
        ? String((row as Record<string, unknown>)[key])
        : match,
    )
    .replace(/%s/g, String(row));
}
function makeTest(mode: Mode) {
  const register = (name: string, fn?: TestFunction) => {
    if (!fn && mode !== "todo")
      throw new Error(`Missing test function: ${name}`);
    tests.push({ name, fn, mode, suite: current, file });
  };
  return Object.assign(register, {
    each:
      <T>(rows: readonly T[]) =>
      (
        name: string,
        fn: (row: T, context: TestContext) => void | Promise<void>,
      ) =>
        rows.forEach((row, index) =>
          register(title(name, row, index), (context) => fn(row, context)),
        ),
  });
}
export const it = Object.assign(makeTest("normal"), {
  skip: makeTest("skip"),
  only: makeTest("only"),
  todo: (name: string) => makeTest("todo")(name),
});
export const test = it;
function makeSuite(mode: Mode) {
  const register = (name: string, fn: () => void) => {
    const parent = current;
    current = {
      name,
      mode,
      parent,
      beforeAll: [],
      afterAll: [],
      beforeEach: [],
      afterEach: [],
    };
    try {
      const returned = fn() as unknown;
      if (returned && typeof returned === "object" && "then" in returned)
        throw new Error("describe callbacks must be synchronous");
    } finally {
      current = parent;
    }
  };
  return Object.assign(register, {
    each:
      <T>(rows: readonly T[]) =>
      (name: string, fn: (row: T) => void) =>
        rows.forEach((row, index) =>
          register(title(name, row, index), () => fn(row)),
        ),
  });
}
export const describe = Object.assign(makeSuite("normal"), {
  skip: makeSuite("skip"),
  only: makeSuite("only"),
});
export const beforeAll = (fn: TestFunction) => {
  current.beforeAll.push(fn);
};
export const afterAll = (fn: TestFunction) => {
  current.afterAll.push(fn);
};
export const beforeEach = (fn: TestFunction) => {
  current.beforeEach.push(fn);
};
export const afterEach = (fn: TestFunction) => {
  current.afterEach.push(fn);
};
const ancestry = (suite: Suite): Suite[] =>
  suite.parent ? [...ancestry(suite.parent), suite] : [suite];
async function bounded(
  fn: TestFunction,
  result: CaseResult,
  timeout: number,
): Promise<void> {
  const controller = new AbortController();
  let active = true;
  let timer: ReturnType<typeof setTimeout>;
  let evaluatorError: unknown;
  const pending: Promise<unknown>[] = [];
  const context: TestContext = {
    signal: controller.signal,
    evaluate(evaluator, input) {
      if (!active)
        return Promise.reject(new Error("Evaluation context has expired"));
      const start = performance.now();
      const promise = Promise.resolve()
        .then(() => evaluator.evaluate(input, { signal: controller.signal }))
        .then((value) => {
          if (!value || !("value" in value))
            throw new Error("Evaluator must return a result containing value");
          if (active)
            result.evaluations.push({
              name: evaluator.name,
              reporter: evaluator.reporter,
              status: "completed",
              durationMs: performance.now() - start,
              result: value,
            });
          return value;
        })
        .catch((error: unknown) => {
          evaluatorError = error;
          if (active)
            result.evaluations.push({
              name: evaluator.name,
              reporter: evaluator.reporter,
              status: "error",
              durationMs: performance.now() - start,
              error: errorText(error),
            });
          throw error;
        });
      pending.push(promise);
      void promise.catch(() => {});
      return promise;
    },
  };
  try {
    await Promise.race([
      Promise.resolve()
        .then(() => fn(context))
        .then(async () => {
          await Promise.all(pending);
          if (evaluatorError) throw evaluatorError;
        }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error(`Timed out after ${timeout}ms`));
        }, timeout);
      }),
    ]);
  } finally {
    active = false;
    clearTimeout(timer!);
    controller.abort();
  }
}
export async function run(
  config: Config = {},
  onProgress?: (event: ProgressEvent) => void,
): Promise<RunReport> {
  const timeout = config.timeout ?? 30000;
  const repeat = config.repeat ?? 1;
  if (
    !Number.isFinite(timeout) ||
    timeout <= 0 ||
    !Number.isSafeInteger(repeat) ||
    repeat < 1
  )
    throw new Error("timeout must be positive and repeat a positive integer");
  const report: RunReport = {
    version: 1,
    startedAt: new Date().toISOString(),
    durationMs: 0,
    cases: [],
    errors: [],
  };
  const start = performance.now();
  const focused = tests.some(
    (t) =>
      t.mode === "only" || ancestry(t.suite).some((s) => s.mode === "only"),
  );
  if (focused && !(config.allowOnly ?? !process.env.CI))
    report.errors.push(
      "Focused tests are forbidden; remove .only or set allowOnly",
    );
  const selected = tests.filter(
    (t) =>
      !config.grep ||
      [...ancestry(t.suite).map((s) => s.name), t.name]
        .join(" ")
        .includes(config.grep),
  );
  if (!selected.length) report.errors.push("No tests matched");
  if (report.errors.length) return report;
  const isSkipped = (t: Test) =>
    t.mode === "skip" ||
    ancestry(t.suite).some((s) => s.mode === "skip") ||
    (focused &&
      t.mode !== "only" &&
      !ancestry(t.suite).some((s) => s.mode === "only"));
  const total = selected.reduce(
    (sum, t) => sum + (isSkipped(t) || t.mode === "todo" ? 1 : repeat),
    0,
  );
  const emit = (type: "case:start" | "case:end", test: CaseResult) =>
    onProgress?.({
      type,
      current: report.cases.length,
      total,
      test: structuredClone(test),
    });
  const initialized = new Map<Suite, unknown>();
  const activated: Suite[] = [];
  const caseSuites = new Map<string, Suite[]>();
  for (const [index, t] of selected.entries()) {
    const chain = ancestry(t.suite);
    const skip = isSkipped(t);
    for (
      let attempt = 1;
      attempt <= (skip || t.mode === "todo" ? 1 : repeat);
      attempt++
    ) {
      const result: CaseResult = {
        id: `${index}:${attempt}`,
        file: t.file,
        name: [...chain.map((s) => s.name).filter(Boolean), t.name].join(" > "),
        attempt,
        status: skip ? "skipped" : t.mode === "todo" ? "todo" : "passed",
        durationMs: 0,
        evaluations: [],
      };
      report.cases.push(result);
      caseSuites.set(result.id, chain);
      emit("case:start", result);
      if (skip || t.mode === "todo") {
        emit("case:end", result);
        continue;
      }
      const caseStart = performance.now();
      try {
        for (const suite of chain) {
          if (!initialized.has(suite)) {
            activated.push(suite);
            initialized.set(suite, undefined);
            try {
              for (const hook of suite.beforeAll)
                await bounded(hook, result, timeout);
            } catch (error) {
              initialized.set(suite, new Error(errorText(error)));
            }
          }
          if (initialized.get(suite)) throw initialized.get(suite);
        }
        for (const suite of chain)
          for (const hook of suite.beforeEach)
            await bounded(hook, result, timeout);
        await bounded(t.fn!, result, timeout);
      } catch (error) {
        result.status = error instanceof AssertionError ? "failed" : "error";
        result.error = errorText(error);
      } finally {
        for (const suite of [...chain].reverse())
          for (const hook of suite.afterEach) {
            try {
              await bounded(hook, result, timeout);
            } catch (error) {
              result.status = "error";
              result.error = [result.error, `afterEach: ${errorText(error)}`]
                .filter(Boolean)
                .join("\n");
            }
          }
      }
      result.durationMs = performance.now() - caseStart;
      emit("case:end", result);
    }
  }
  for (const suite of activated.reverse())
    for (const hook of suite.afterAll) {
      const cleanup: CaseResult = {
        id: "cleanup",
        name: suite.name,
        attempt: 1,
        status: "passed",
        durationMs: 0,
        evaluations: [],
      };
      try {
        await bounded(hook, cleanup, timeout);
      } catch (error) {
        report.errors.push(`afterAll ${suite.name}: ${errorText(error)}`);
      }
    }
  for (const { suite, fn } of aggregateHooks) {
    if (!initialized.has(suite)) continue;
    const scopedReport = structuredClone({
      ...report,
      cases: report.cases.filter((result) =>
        caseSuites.get(result.id)!.includes(suite),
      ),
    });
    const result: CaseResult = {
      id: "aggregate",
      name: suite.name,
      attempt: 1,
      status: "passed",
      durationMs: 0,
      evaluations: [],
    };
    try {
      await bounded(
        ({ signal }) => fn({ report: scopedReport, signal }),
        result,
        timeout,
      );
    } catch (error) {
      report.errors.push(`afterEval ${suite.name}: ${errorText(error)}`);
    }
  }
  report.durationMs = performance.now() - start;
  onProgress?.({
    type: "run:end",
    current: report.cases.length,
    total,
    errors: [...report.errors],
  });
  return report;
}
