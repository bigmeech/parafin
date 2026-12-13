# Framework concepts

[Documentation index](README.md)

## The evaluation pipeline

```text
Dataset row → application output → evaluator observation → assertion
                                      ↓
                              retained case record
                                      ↓
                         aggregate assertions and reports
```

The application produces the result being tested. An evaluator measures it. An assertion applies a requirement to the measurement. A reporter presents the observations and test outcomes. These responsibilities share one runner but remain distinct.

## Tests and suites

`describe` registers a suite. `it` registers a case. `it.each` registers one case per dataset row. Registration happens while the CLI imports test files; test functions execute later. Suite callbacks must be synchronous. Load asynchronous fixtures in `beforeAll`, not an async `describe` callback.

The CLI imports discovered files in sorted path order. Cases run sequentially in registration order. Repeats for a case execute before the next case. There is no worker pool or concurrency option. If your test uses `Promise.all` itself, that work can still run concurrently; await requests individually when you need strict request order.

## Evaluators and observations

An `Evaluator<I, V>` accepts input `I` and returns `EvaluationResult<V>`. It has a display name and an optional stable reporter ID. For example, an exact-match evaluator returns a boolean, a retrieval evaluator returns a score, and classification returns correctness plus expected/predicted label metadata.

Call the context's `evaluate(evaluator, input)` to record results. Calling `evaluator.evaluate` directly computes a value but bypasses runner recording. A single case can record several observations.

An observation with `value: false` is not an execution error. It means the measurement completed and reported a negative result. Similarly, a score of 0.4 is not automatically a failed test. The test must assert the appropriate threshold.

## Outcomes

| Outcome   | Meaning                                                                              |
| --------- | ------------------------------------------------------------------------------------ |
| `passed`  | The case completed without an assertion or execution failure.                        |
| `failed`  | A Parafin assertion threw `AssertionError`.                                          |
| `error`   | Execution failed, an evaluator failed, setup/teardown failed, or a timeout occurred. |
| `skipped` | The case was excluded by skip or focus selection.                                    |
| `todo`    | A named placeholder has no executable body.                                          |

An error thrown by Node's `assert` or another assertion library is not Parafin's `AssertionError` and is generally reported as an execution error. Prefer Parafin's `expect` when you want assertion failures categorized as `failed`.

Completed observations remain in the report when a later assertion fails. Evaluator errors are recorded separately and cannot be turned into success merely by catching the evaluator rejection inside a case.

## Lifecycle

For an active case, the runner initializes ancestor suites, runs their `beforeEach` hooks from outer to inner, executes the case, then runs `afterEach` hooks from inner to outer. A suite's `beforeAll` runs once when that suite is first used. After all cases, initialized suites are cleaned up in reverse activation order using `afterAll`.

`afterEval` callbacks run after cases and teardown. Each receives a detached report snapshot containing its declaring suite's cases and descendant cases. They execute only for initialized suites. Their failures become run errors, rather than changing an individual case's status. Therefore, all case rows can pass while the overall run fails an aggregate threshold.

Global run errors in an `afterEval` snapshot are not restricted to one suite. The snapshot is for assertions, not for modifying the final report.

## Timeouts and cancellation

`timeout` applies separately to a test callback and to each hook invocation. It is not a single budget for the entire run, and displayed case duration can include setup and teardown.

Every callback gets an `AbortSignal`. Pass it to `fetch`, polling waits and supported provider clients. Parafin aborts it when the callback finishes or times out. JavaScript cannot forcibly stop arbitrary work that ignores the signal. Do not start detached requests that outlive a test.

## Per-case versus aggregate requirements

Use per-case assertions for invariants: a response must have a citation, an endpoint must reject an invalid payload, or a deterministic function must return an exact result.

Use `afterEval` for dataset requirements: recall must exceed a chosen threshold or every planned sample must have an observation. Assert sample count alongside quality so errors or missing observations do not make an incomplete dataset look successful. Repeats add observations and contribute to aggregate metrics; they are independent attempts, not retries that hide an earlier failure.

## Reporter ownership

Each built-in evaluator identifies its reporter type. The shared runner stores that ID. The report layer uses it to select summaries and presentation. Several named rubric evaluators share the rubric reporter but retain separate named summaries.

Classification grouping includes evaluator name, ordered labels and the explicit positive label. Give experiments distinct names when they must not be pooled. Reporters do not change test verdicts.
