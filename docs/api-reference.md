# API reference

Use this page to look up exact function names and options. Start with [getting started](getting-started.md) if this is your first test. The [glossary](glossary.md) explains unfamiliar terms.

In the signatures below, `?` means optional, `Promise` means you should `await` the result, and `I` / `V` are placeholders for the input and returned value types. `readonly` means you should not change the collection through that reference. Imports use the installed package name.

## Package entry points

| Import                                   | Contents                                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `@bigmeech/parafin`                      | Runner, assertions, configuration, evaluator types and classification metrics |
| `@bigmeech/parafin/evals`                | Built-in evaluator factories                                                  |
| `@bigmeech/parafin/evals/classification` | Classification factory and its types                                          |
| `@bigmeech/parafin/reporters`            | Console, JSON, HTML, evaluator reporters, progress and report server          |

Faithfulness and the full retrieval strategy are new and are not included in the published `0.1.0` package yet.

## Suites and cases

| API                                 | Behavior                                              |
| ----------------------------------- | ----------------------------------------------------- |
| `describe(name, fn)`                | Register a suite; callback must be synchronous        |
| `describe.each(rows)(template, fn)` | Register one suite per row; callback receives the row |
| `describe.skip`, `describe.only`    | Skip or focus suites; each supports `.each`           |
| `it(name, fn)`                      | Register a test; callback receives `TestContext`      |
| `test`                              | Alias of `it`                                         |
| `it.each(rows)(template, fn)`       | Register cases; callback receives `(row, context)`    |
| `it.skip`, `it.only`                | Skip or focus cases; each supports `.each`            |
| `it.todo(name)`                     | Register an unimplemented case without a callback     |

Templates support `$property` for direct object properties, `$#` for the zero-based index, and `%s` for string conversion of the row. Use `it.skip.each(rows)(...)`, not `it.each(rows).skip(...)`.

`TestContext` contains `signal: AbortSignal` and `evaluate(evaluator, input)`, which returns a promise of the evaluator's result and records the observation. Await it. A returned `false` or low score does not itself fail a test: assert your acceptance criterion.

## Hooks

`beforeAll`, `afterAll`, `beforeEach`, and `afterEach` accept a synchronous or asynchronous callback receiving `TestContext`. They apply to their registration scope. Outer setup precedes inner setup; teardown unwinds inner scopes first.

`afterEval(fn)` receives `{ report, signal }` after suite teardown. Its report is a detached snapshot filtered to cases belonging to its suite and descendants. Run-level errors remain visible. Throwing in this hook adds a run error. Use it for dataset-wide acceptance criteria.

Callbacks execute sequentially. Timeout applies separately to each callback; cancellation is cooperative through the signal. It cannot forcibly terminate arbitrary JavaScript or undo an external request.

## Configuration

`defineConfig(config: Config): Config` is an identity helper for typed configuration.

| Field                 | Default / behavior                                                        |
| --------------------- | ------------------------------------------------------------------------- |
| `include?: string[]`  | CLI defaults to `evals/**/*.eval.ts` and `evals/**/*.eval.js`             |
| `timeout?: number`    | `30000` milliseconds; positive finite number                              |
| `repeat?: number`     | `1`; positive safe integer; repeats are observations, not retries         |
| `grep?: string`       | Case-sensitive literal substring of full case name                        |
| `allowOnly?: boolean` | Focus allowed outside CI; forbidden when `CI` is truthy unless overridden |
| `progress?: boolean`  | CLI progress enabled when console output is selected unless false         |
| `reporters?`          | Output definitions described below                                        |
| `evaluatorReporters?` | Replacement list of evaluator reporter plugins                            |

Output definitions are `["console"]`, `["json", { output, title? }]` or `["html", { output, title? }]`. `title` is used for HTML. Defaults write console output, `reports/evaluation.json`, and `reports/evaluation.html`.

Configuration discovery searches `parafin.config.ts`, then `.mjs`, then `.js`. Export the configuration as the default export.

## Programmatic runner

- `run(config = {}, onProgress?): Promise<RunReport>` executes registered cases sequentially. It does not discover/import files, print reports, or write outputs itself.
- `resetRegistry(): void` clears registered suites, hooks and file attribution. Useful when embedding the runner; Node's module cache still applies.
- `setTestFile(file?: string): void` attributes subsequent registrations to a file; the CLI sets this during imports.

Progress callbacks receive `case:start`, `case:end`, and `run:end` events. Case events include `current`, `total`, and `test`; the final event includes `current`, `total`, and `errors`. Counts include planned repeated attempts, skipped and todo cases. Callbacks are synchronous; avoid throwing from them. Early validation exits, such as no matching cases, do not produce normal progress events.

## Assertions

`expect(actual)` returns the following matchers. `.not` negates them.

| Matcher                          | Meaning                                     |
| -------------------------------- | ------------------------------------------- |
| `toBe(expected)`                 | `Object.is` equality                        |
| `toEqual(expected)`              | Deep strict equality                        |
| `toBeTruthy()` / `toBeFalsy()`   | JavaScript truthiness                       |
| `toBeDefined()`                  | Value is not `undefined`; `null` is defined |
| `toContain(expected)`            | Array membership or string substring        |
| `toHaveLength(length)`           | Matching `.length`                          |
| `toMatch(regexp)`                | String matches a regular expression         |
| `toBeGreaterThanOrEqual(number)` | Finite numeric lower bound                  |
| `toBeLessThanOrEqual(number)`    | Finite numeric upper bound                  |

Numeric matchers reject invalid numeric inputs even with `.not`. Assertion failures throw exported `AssertionError`. There are no `toThrow`, promise matchers, snapshots or mocking APIs.

## Evaluator contract

```ts
import { defineEvaluator } from "@bigmeech/parafin";

export const nonempty = defineEvaluator<string, boolean>({
  name: "Nonempty answer",
  reporter: "nonempty",
  evaluate(input, { signal }) {
    signal.throwIfAborted();
    return { value: input.trim().length > 0 };
  },
});
```

`defineEvaluator<I, V>(evaluator): Evaluator<I, V>` is an identity helper. The contract has `name`, optional `reporter`, and `evaluate(input, { signal })`, returning `EvaluationResult<V>` or its promise.

A result has required `value` and optional `retrieval` ranking details, `faithfulness` claim details, `explanation: string`, `measurements: Record<string, number>`, and classification metadata `{ labels, expected, predicted, positive? }`. Use JSON-serializable values if results will be written to reports.

## Built-in evaluators

An evaluator is a reusable check. For search checks, **K** is the number of results to inspect and **relevant** means useful for the query. The [search example](glossary.md#a-small-search-example) explains these scores without formulas.

All factories below are exported from `@bigmeech/parafin/evals`. Inputs go to `context.evaluate(factoryResult, input)`.

| Factory                                        | Input                                                                                 | Value and constraints                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `faithfulness({ name?, judge })`               | `{ answer, sources }`                                                                 | Fraction of claims supported by sources, according to your judge            |
| `exactMatch<T>()`                              | `{ expected: T, actual: T }`                                                          | True if both values match, including nested objects                         |
| `containsFacts()`                              | `{ answer: string, facts: readonly string[] }`                                        | Fraction of literal, case-sensitive facts found; facts must be nonempty     |
| `classification({ labels, positive?, name? })` | `{ expected, predicted }`                                                             | Boolean label equality plus matrix metadata                                 |
| `precisionAtK({ k })`                          | `{ retrievedIds, relevantIds }`                                                       | Hits in first k divided by k                                                |
| `recallAtK({ k })`                             | Same retrieval input                                                                  | Hits in first k divided by unique relevant IDs                              |
| `reciprocalRank({ k })`                        | Same retrieval input                                                                  | 1 divided by the position of the first useful result within k; zero if none |
| `ndcg({ k })`                                  | Same retrieval input                                                                  | Score rewarding useful results near the top; each result is useful or not   |
| `schema<T>(typeGuard)`                         | `unknown`                                                                             | Boolean result of a synchronous type guard                                  |
| `citationValidity()`                           | `{ citations: readonly { sourceId: string }[], allowedSourceIds: readonly string[] }` | Every cited source is on the allowed list; empty citations pass             |
| `rubric<I>({ name, judge })`                   | `I`                                                                                   | Judge returns a finite numeric score from 0 to 1                            |
| `pairwise<I>({ name, judge })`                 | `I`                                                                                   | Judge returns `"a"`, `"b"`, or `"tie"`                                      |

Retrieval ID collections are readonly string arrays. `k` must be a positive safe integer, relevant IDs must be nonempty, and duplicate retrieved IDs are rejected. Relevant IDs are deduplicated. Missing retrieved positions count as misses for precision.

Judge callbacks receive `(input, { signal })` and return a promise of `EvaluationResult<V>`. Supply your own model/provider call or other judging logic. Parafin validates returned values but does not choose or invoke a model automatically.

Stable reporter IDs are `retrieval`, `faithfulness`, `exact-match`, `contains-facts`, `classification`, `precision`, `recall`, `reciprocal-rank`, `ndcg`, `schema`, `citation-validity`, `rubric`, and `pairwise`.

## Retrieval strategy

`retrieval({ name?, k? }): RetrievalEvaluator` is exported from `@bigmeech/parafin/evals` and `@bigmeech/parafin/evals/retrieval`. It complements the existing scalar retrieval checks without changing them.

Input: `{ query: string, retrievedIds: readonly string[], relevantIds: readonly string[] }`. Cutoffs are supplied as `k: readonly number[]`, defaulting to `[1, 3, 5, 10]`. The default name is `retrieval`.

`value: RetrievalMetrics` contains full-ranking `reciprocalRank`, `averagePrecision`, and `atK: RetrievalAtK[]`. Each cutoff row contains `k`, `precision`, `recall`, `hitRate`, `reciprocalRank`, `averagePrecision`, and `ndcg`. `result.retrieval` stores a snapshot of query, IDs, and cutoffs.

`evaluator.summarize(report): RetrievalSummary` returns named query averages (MRR, MAP and scores at each cutoff), case details, error count, and empty-ranking count. `retrievalSummaries(report, definitions = [])` returns all groups; definitions `{ name, k }` can preseed empty groups. Conflicting cutoff lists under the same name are rejected. No observations means null averages. Errors do not contribute to averages; empty rankings contribute zeros.

Reference IDs are deduplicated; retrieved IDs must be unique. Both require nonempty strings. At least one reference ID is required. Relevance is binary. AP divides by the total count of relevant reference IDs, including missing documents. Precision@K divides by K even with fewer results. Full-ranking metrics use all supplied results. Details and examples: [Testing search results](retrieval.md).

The default `retrievalReporter` is exported from `@bigmeech/parafin/reporters`. It provides console summaries and an HTML ranking report, including a dedicated evaluator page. Types are exported from both retrieval entry points.

## Faithfulness

`faithfulness({ name?, judge }): FaithfulnessEvaluator` is exported from `@bigmeech/parafin/evals` and `@bigmeech/parafin/evals/faithfulness`.

Input: `{ answer: string, sources: readonly { id: string, text: string }[] }`.

The async `judge(input, { signal })` returns `{ claims }`. Each claim has `text`, `verdict: "supported" | "unsupported" | "contradicted"`, `explanation`, and `sourceIds: readonly string[]`. Text and explanations must be nonempty. Source IDs must be unique and known; supported/contradicted claims require at least one reference. Empty answers and empty claim lists are rejected. Empty source lists allow only unsupported claims.

The value is supported claims divided by total claims. `result.faithfulness.claims` contains copied details. `measurements` contains `claims`, `supported`, `unsupported`, and `contradicted` counts. The default name and reporter ID are `faithfulness`.

`evaluator.summarize(report)` returns a `FaithfulnessSummary` for its name, including an empty summary if no observations match. `faithfulnessSummaries(report)` returns all named summaries. The dedicated `faithfulnessReporter` is exported from `@bigmeech/parafin/reporters` and included in the defaults. See the [faithfulness guide](faithfulness.md) for summary fields, averaging rules, and judging limits.

## Classification and metrics

Classification checks category choices. A metric is a number describing the results. Start with `samples` (how many answers were checked) and `accuracy` (the fraction that were correct). The [category tutorial](classification.md) explains the other scores with examples.

`classification({ labels, positive?, name? })` returns a `ClassificationEvaluator<L>`, which extends the regular evaluator with `summarize(report): Matrix`.

Labels must contain at least two unique strings that are not empty or whitespace-only. Expected and predicted values must belong to the configured labels. `positive` is optional and only valid for two labels. The default name is `classification`. Configuration is captured when the evaluator is created.

`confusionMatrices(report, definitions = []): Matrix[]`, exported from `@bigmeech/parafin`, groups observations by name, ordered labels and positive label. Optional definitions `{ name, labels, positive? }` preseed empty matrices.

A `Matrix` contains:

- `name`, `labels`, optional `positive`, `counts` (actual rows, predicted columns), `samples`, and `accuracy`.
- `perClass`: each label's `tp`, `fp`, `fn`, `tn`, `precision`, `recall`, `f1`, and `support`.
- `macro`, `micro`, and `weighted`: precision, recall and F1 aggregates.
- `balancedAccuracy`: macro recall.
- `binary`: positive-class metrics plus `specificity`, `falsePositiveRate`, `falseNegativeRate`, and `negativePredictiveValue`, or `null` without a positive label.
- `cases`: `{ caseId, expected, predicted }` observations for drill-down.

Undefined ratios are `null`, not zero. Macro averages exclude undefined terms; weighted averages renormalize over defined terms by support. Completed observations are included even when their enclosing case fails. Error observations are excluded. See [classification](classification.md) for an example and metric definitions.

## Report data

This is the saved information you can inspect after a run. A case is one test attempt; an evaluation record is one check made inside it. One test can contain several checks.

`RunReport` has `version: 1`, `startedAt`, `durationMs`, `cases: CaseResult[]`, and `errors: string[]`.

Each case has `id`, `name`, optional `file`, one-based `attempt`, `durationMs`, `evaluations`, optional `error`, and a status:

| Status    | Meaning                                                         |
| --------- | --------------------------------------------------------------- |
| `passed`  | Callback and applicable per-case work completed without failure |
| `failed`  | An assertion failed                                             |
| `error`   | Execution, evaluator or timeout failure                         |
| `skipped` | Explicitly skipped                                              |
| `todo`    | Registered without an implementation                            |

Aggregate/teardown errors can fail the run without changing previously completed case statuses. Evaluation records contain `name`, optional `reporter`, `status: "completed" | "error"`, `durationMs`, optional `result`, and optional `error`.

## Reporter functions

Import from `@bigmeech/parafin/reporters`:

| API                                                 | Return / behavior                                                                |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| `consoleReport(report, options?)`                   | String; options include `color` and evaluator `reporters`                        |
| `consoleProgress(event)`                            | Plain append-only progress string                                                |
| `createProgressDisplay(options?)`                   | `{ onEvent, stop }`; options: `stream`, `interactive`, `color`                   |
| `jsonReport(report, reporters?)`                    | JSON string with raw report and summaries                                        |
| `htmlReport(report, title?, reporters?)`            | Standalone HTML string                                                           |
| `writeReport(path, content)`                        | Promise; creates parent directories                                              |
| `writeEvaluatorReports(output, report, reporters?)` | Promise of `{ id, path }[]`; writes focused HTML pages beside output             |
| `serveReports(directory, port = 4173)`              | Promise of `{ url, pages, close }`; loopback server; `close()` returns a promise |
| `valueReporter(id)`                                 | Generic scalar/categorical evaluator reporter                                    |
| `defaultEvaluatorReporters`                         | Default plugin list                                                              |

Named plugins: `retrievalReporter`, `faithfulnessReporter`, `classificationReporter`, `exactMatchReporter`, `containsFactsReporter`, `precisionAtKReporter`, `recallAtKReporter`, `reciprocalRankReporter`, `ndcgReporter`, `schemaReporter`, `citationValidityReporter`, `rubricReporter`, and `pairwiseReporter`.

`EvaluatorReporter` requires `readonly id`, `summarize(report): unknown`, and `html(summary): string`; optional members are `console(summary): string` and `readonly script: string`. Duplicate IDs are rejected. See [reports](reports.md) for extension and serving examples.

## CLI

```sh
parafin run [files-or-globs] [--config file] [--grep text] [--repeat N] [--timeout ms]
parafin serve [directory] [--port number]
parafin --help
```

Explicit files accept `.ts`, `.mts`, `.js`, and `.mjs`. Glob support includes `**`, `*`, and `?`; quote patterns to let Parafin expand them. Files are sorted before import. CLI overrides are applied over configuration values.

`run` exits with code 1 for failed/error cases or run-level errors, including no matched tests. Native TypeScript loading strips types; it does not type-check. Use your project's TypeScript checker separately. There is no parallelism flag, watch mode or combined run-and-serve command.

## Classification confidence

`classificationConfidence({ labels, positive, name?, threshold?, bins? })` evaluates binary positive-class probabilities through the shared runner. Inputs are `{ expected, probability }`; results include predicted category, correctness, Brier score and log loss. `summarize(report)` adds ROC AUC, average precision, calibration and threshold tables.

See the [complete API and calculation conventions](classification-confidence.md#api-reference). The reporter is `classificationConfidenceReporter` with ID `classification-confidence`. This feature is unreleased.
