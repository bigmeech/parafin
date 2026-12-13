# Parafin

A TypeScript test runner for AI evaluations. One `describe` / `it.each` / `evaluate` interface for deterministic checks, classification, retrieval, and provider-neutral model judges. No external model calls by default. Terminal presentation uses small runtime dependencies.

## Terminal preview

Live sequential progress, captured during the [classification demo](examples/classification.eval.ts):

![Parafin terminal showing four of ten cases completed, a progress bar, the active case, and outcome counts](docs/images/terminal-progress.png)

The completed run shows grouped cases, evaluator metrics, and links to the combined HTML report and evaluator-specific report:

![Parafin terminal showing ten passing cases, binary and multiclass metrics, and generated HTML report links](docs/images/terminal-results.png)

These screenshots replay the actual ANSI output of `node dist/cli.js run examples/classification.eval.ts` in a terminal emulator. The demo uses synthetic predictions and aggregate thresholds: a passing run does not mean every prediction is correct. Timings and local report paths vary by machine. Run `npm run demo:classification` to try it yourself.

## Documentation

Start with the [documentation index](docs/README.md) for tutorials, framework concepts, API testing, classification, reports, and the full API reference.

## Development

Requires Node **22.18+** (Node 24 recommended). TypeScript test/config files use Node's native type stripping; use erasable TypeScript syntax and explicit file extensions for local imports. Parafin does not type-check test files during execution. Run your project's TypeScript checker separately. TypeScript path aliases and non-erasable constructs are not supported by the loader.

```sh
npm install
npm test
npm run demo
```

The demo deliberately contains one false positive and one false negative. **Its exit code is 1 by design.** The library's test suite passes. Open `reports/evaluation.html` for an interactive report or inspect `reports/evaluation.json`.

## Write an evaluation

```ts
import { describe, it, expect } from "parafin";
import { classification } from "parafin/evals";

const decisions = classification({
  name: "Answerability",
  labels: ["answer", "abstain"] as const,
  positive: "answer",
});

const cases = [
  { id: "known", expected: "answer", predicted: "answer" },
  { id: "unknown", expected: "abstain", predicted: "abstain" },
] as const;

describe("Assistant", () => {
  it.each(cases)("$id", async (row, { evaluate }) => {
    // Replace row.predicted with your application response.
    const result = await evaluate(decisions, row);
    expect(result.value).toBe(true);
  });
});
```

```sh
parafin run evals/assistant.eval.ts
parafin run --grep Answerability --repeat 5
parafin run --timeout 10000
```

While developing this repository, use `node dist/cli.js` in place of `parafin`. In a consuming project, install the package and use `npx parafin run`. `npm pack` builds a distributable package; nothing is published automatically.

## Runner

- `describe`, nested suites, `describe.each`, `.skip`, `.only`.
- `it` / `test`, `it.each`, `.skip`, `.only`, `.todo`.
- Dataset names support `$field`, `$#` (zero-based row index), and `%s`.
- `beforeAll`, `afterAll`, `beforeEach`, `afterEach` accept the same context as tests.
- Hooks and tests run serially. Before hooks run outer-to-inner, after hooks inner-to-outer. Suite-wide teardown occurs at the end of the run in reverse activation order.
- Each repeated attempt is retained separately. No automatic retry or best-result selection.
- Classification observations remain recorded when later assertions fail.
- Assertion failures, execution/evaluator errors, skipped cases and TODOs are distinct.
- Empty selections fail. `.only` is rejected in CI unless `allowOnly: true` is explicit.
- Test and hook timeouts each have their own budget. They abort `context.signal`; providers must cooperate with cancellation. JavaScript cannot forcibly terminate an uncooperative function. Late results cannot mutate completed reports.
- Always await `evaluate()`. The runner also waits for evaluations launched before a test returns and treats swallowed evaluator exceptions as execution errors.
- Suite declaration callbacks must be synchronous. Hooks are the place for asynchronous setup.

## Assertions

`toBe`, `toEqual`, `toBeTruthy`, `toBeFalsy`, `toBeDefined`, `toContain`, `toHaveLength`, `toMatch`, `toBeGreaterThanOrEqual`, `toBeLessThanOrEqual`, and `.not`.

Numeric assertions reject undefined, null and non-finite metrics rather than treating missing data as success.

## Implemented evaluators

All use `await evaluate(evaluator, input)`. An evaluator produces observations; an explicit assertion determines the acceptance threshold.

| Evaluator                                      | Input / semantics                                                                                  |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `exactMatch<T>()`                              | Deep equality of `{ expected, actual }`                                                            |
| `containsFacts()`                              | Fraction of literal reference strings present in `{ answer, facts }`; not semantic correctness     |
| `classification({ labels, positive?, name? })` | `{ expected, predicted }`; boolean correctness and matrix observation                              |
| `precisionAtK({ k })`                          | Relevant hits divided by k; absent result slots count as misses                                    |
| `recallAtK({ k })`                             | Relevant hits divided by number of distinct relevant reference IDs                                 |
| `reciprocalRank({ k })`                        | Reciprocal rank of first relevant result, limited to k                                             |
| `ndcg({ k })`                                  | Binary-relevance normalized discounted cumulative gain                                             |
| `schema(typeGuard)`                            | Caller-supplied structural validation; can wrap your schema library                                |
| `citationValidity()`                           | Every `citations[].sourceId` belongs to `allowedSourceIds`; does not establish support or coverage |
| `rubric({ name, judge })`                      | Provider-neutral asynchronous judge returning a finite 0–1 score                                   |
| `pairwise({ name, judge })`                    | Provider-neutral judge returning `a`, `b`, or `tie`                                                |

Retrieval evaluators take `{ retrievedIds, relevantIds }`. Empty relevance references and duplicate retrieval IDs are errors. An empty citation list passes membership validation vacuously; assert citation presence separately when required.

### Custom evaluator

```ts
import { defineEvaluator } from "parafin";

const latency = defineEvaluator<{ elapsedMs: number }, number>({
  name: "Latency (ms)",
  evaluate: ({ elapsedMs }) => ({
    value: elapsedMs,
    measurements: { milliseconds: elapsedMs },
  }),
});
```

Values retain their native type and units. Evaluations can return `explanation` and numeric `measurements`. Results must be JSON-serializable for JSON/HTML reporting. Do not put credentials, private documents, or sensitive inputs in report explanations; reports contain the results you supply.

A real model judge is supplied by the application; Parafin never invents a groundedness score. Pass the evaluation's abort signal to your provider request. Model judge failures are errors, not zero scores.

## Configuration

```ts
// parafin.config.ts
import { defineConfig } from "parafin";
export default defineConfig({
  include: ["evals/**/*.eval.ts"],
  timeout: 30000,
  repeat: 1,
  reporters: [
    ["console"],
    ["json", { output: "reports/evaluation.json" }],
    [
      "html",
      { output: "reports/evaluation.html", title: "Assistant evaluation" },
    ],
  ],
});
```

The CLI supports files and simple `*`, `**`, `?` globs relative to the working directory. `--config`, `--grep`, `--repeat` and `--timeout` override defaults. It ignores node_modules, .git, dist and reports during discovery. Test import failures return a nonzero exit code before a report is generated.

## Reports and metrics

The HTML report is self-contained: no external assets, service, CDN, or network calls. It supports multiclass matrices, counts and row/overall percentages, clickable matrix-cell case filtering, text/status filters, and expandable evaluator results and errors. Test-provided text is rendered as text, never executable HTML.

Matrices use **rows = actual** and **columns = predicted**. Per-class metrics are one-versus-rest. Undefined metrics are `null` in JSON and `N/A` in HTML. The optional positive label enables binary TP/FP/FN/TN and rate summaries. It must name one of exactly two labels; without it only multiclass/per-class summaries are reported.

Aggregation groups observations by evaluator name, ordered labels and positive-label definition; use distinct names for different tasks or experiments. Each completed classification evaluation contributes one observation, including repeated attempts. Execution errors before a classification result do not count as false predictions. Review run errors alongside metrics so outages cannot appear as improved quality.

Programmatic use: `run(config)` returns a `RunReport`; `confusionMatrices(report)` computes matrices; `htmlReport(report)` and `writeReport(path, content)` are available from `parafin/reporters`. `resetRegistry()` clears registered tests between embedded runs.

## Evaluator roadmap

The 11 built-in evaluators above are implemented. The catalogue below describes proposed additions; these are not yet built-in APIs or a committed release schedule. Some can already be implemented through `defineEvaluator`, `rubric`, or `pairwise` with application-supplied scoring logic.

Every evaluator will use the same `describe` / `it.each` / `evaluate` / `expect` interface and sequential runner, with an appropriate evaluator-owned reporter. Aggregate metrics and visualizations belong to the evaluator's reporter rather than requiring a separate runner.

| Family                    | Proposed evaluators and capabilities                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| Answer quality            | Semantic similarity, factual correctness, completeness, relevance, instruction following            |
| RAG and grounding         | Faithfulness to context, unsupported claims, context relevance, context sufficiency                 |
| Citations                 | Citation presence, claim support, citation completeness, passage accuracy                           |
| Classification extensions | Multilabel classification, top-k accuracy, probability calibration, ROC and precision-recall curves |
| Retrieval extensions      | Average precision/MAP, hit rate, graded-relevance NDCG                                              |
| Structured extraction     | Field accuracy, required-field coverage, entity/span precision and recall                           |
| Text generation           | ROUGE, BLEU, edit distance, embedding similarity                                                    |
| Numerical predictions     | Absolute error, MAE, MSE, RMSE, tolerance checks                                                    |
| Safety                    | Toxicity, sensitive-data leakage, prompt-injection resistance, refusal appropriateness              |
| Fairness                  | Outcome and error-rate differences across specified groups                                          |
| Agents and tools          | Tool selection, argument correctness, execution success, trajectory constraints, task completion    |
| Conversations             | Context retention, consistency, goal completion across turns                                        |
| Robustness                | Paraphrase consistency, noisy-input tolerance, adversarial-input handling                           |
| Reliability               | Repeated-run consistency, failure rate, abstention behavior                                         |
| Performance and cost      | Latency, token usage, cost, request/tool-call budgets                                               |
| Code generation           | Compilation, execution correctness, test-suite success                                              |
| Multimodal                | OCR accuracy, image-question correctness, transcription error rates                                 |
| Human assessment          | Human scores, preferences, reviewer agreement                                                       |

For the initial document-backed assistant use case, proposed priorities are faithfulness, answer correctness, citation support, context sufficiency, and latency/cost. Judge-backed evaluators will require an explicit judge implementation or provider configuration; the existing `rubric` and `pairwise` evaluators do not invoke a model automatically.

## Current boundaries

This is the initial implementation, not every strategy from the design discussion. Browser/API adapters are ordinary code in tests. Built-in browser fixtures, concurrency/process isolation, human-review queues, baseline comparisons, rich trajectory views, report-opening commands and hosted reports are not implemented. Custom evaluators can supply new scoring strategies today through the shared interface.

## Unit tests and coverage

```sh
npm test                 # build, public API type tests, runtime tests
npm run test:coverage    # same checks plus enforced coverage thresholds
```

The suite covers matcher success/failure/negation, evaluator validation and provider failures, retrieval formulas, multiclass matrix accounting, runner hooks/selection/repetition/timeouts, report escaping and file writing, and CLI discovery/configuration/exit codes using isolated temporary projects. Tests run locally without model calls or credentials.

Coverage uses V8 through c8, includes all built library modules (including unimported files), and maps results to TypeScript with source maps. Outputs:

- `coverage/index.html`: browsable source coverage.
- `coverage/lcov.info`: CI/editor integration.
- `coverage/coverage-summary.json`: machine-readable totals.

Enforced global minimums: **100% lines, statements and functions; 99% branches**. A threshold regression makes the coverage command fail. Coverage measures exercised code, not correctness of every possible input. Embedded HTML JavaScript is a generated string: report generation coverage does not measure execution of the browser interactions. Those interactions require separate browser testing.

The development-only `test-exclude` dependency has explicit `glob`/`minimatch` overrides to patched versions because its upstream version ranges otherwise resolve to packages with audit advisories. The full coverage command is tested with these overrides. Terminal presentation dependencies are installed separately as runtime dependencies.

## Classification: complete single-label evaluation

```ts
import { describe, it, afterEval, expect } from "parafin";
import { classification } from "parafin/evals/classification";

const decision = classification({
  name: "Answerability",
  labels: ["answer", "abstain"],
  positive: "answer",
});

const cases = [
  { expected: "answer", predicted: "answer" },
  { expected: "abstain", predicted: "abstain" },
] as const;

describe("Answerability", () => {
  it.each(cases)("case $#", async (row, { evaluate }) => {
    await evaluate(decision, row);
  });

  afterEval(({ report }) => {
    const summary = decision.summarize(report);
    expect(summary.samples).toBe(cases.length);
    expect(summary.binary!.precision).toBeGreaterThanOrEqual(0.95);
    expect(summary.binary!.recall).toBeGreaterThanOrEqual(0.9);
  });
});
```

`classification()` returns a normal evaluator with an additional pure `summarize(report)` method. There is no second runner. Each case yields boolean correctness, an explanation, and expected/predicted observations. Use a per-case assertion if every prediction must be correct, or only record observations and apply aggregate thresholds if some error is acceptable. A test that successfully records an incorrect prediction is not automatically an assertion failure; the matrix still counts that incorrect prediction.

`afterEval` runs after test cases and teardown, receives a detached snapshot of results from its declaring suite (including nested suites), and uses the configured hook timeout. Failed aggregate assertions and callback errors appear in run errors and produce a nonzero CLI exit. Hooks in inactive/skipped suites do not execute. Check `samples` as well as quality: uncompleted evaluations must not make a dataset appear better by disappearing from the denominator.

### Summary fields

- `counts`: actual rows × predicted columns in the configured label order.
- `samples`, `accuracy`, `cases`: completed observation count, overall correctness and links to contributing test attempts.
- `perClass`: one-versus-rest TP, FP, FN, TN, precision, recall, F1 and support.
- `macro`: unweighted mean of defined per-class precision, recall and F1.
- `weighted`: mean weighted by actual class support, renormalized over classes with defined values for that metric.
- `micro`: pooled precision/recall/F1; all equal accuracy for this single-label task.
- `balancedAccuracy`: macro recall over classes with actual support.
- `binary`: positive-class metrics plus specificity, false-positive rate, false-negative rate and negative predictive value; `null` when no positive label was configured.

Undefined divisions return `null`, never a fabricated perfect score. Macro and weighted averages exclude undefined values; this can differ from tools that replace undefined values with zero. Inspect per-class support and undefined metrics when comparing results. With no observations, all metric values are `null` and counts are zero. `summarize()` still returns the configured label structure for empty data.

Definitions are snapshotted when evaluators are created. Labels must be unique, nonempty strings, and unknown expected/predicted labels are execution errors. Positive labels are restricted to binary classification. Aggregation separates different names, label orders and positive-label definitions. Use unique task names to prevent accidental cross-experiment aggregation.

Both JSON and HTML reports include binary and multiclass summaries. JSON includes a top-level `classification` array in addition to the raw run. The HTML report shows macro/micro/weighted tables, balanced accuracy and the explicit positive class alongside its clickable matrix.

```sh
npm run demo:classification
```

This example records synthetic binary and multiclass observations and asserts dataset thresholds. It deliberately contains misclassifications but meets its explicitly chosen demonstration thresholds. No real model is called. Multilabel classification, probability calibration, sample weights and confidence intervals are not part of this evaluator.

## Formatting and linting

Prettier formats source, tests, examples, configuration and documentation. ESLint uses the recommended JavaScript and TypeScript rules with Node globals. `eslint-config-prettier` disables conflicting formatting rules so Prettier owns formatting. Generated build files, reports, coverage and dependencies are excluded from both tools; the generated lockfile is also excluded from formatting.

```sh
npm run format        # Apply formatting
npm run format:check  # Check formatting without changes
npm run lint          # Check code; warnings fail the command
npm run lint:fix      # Apply available automatic lint fixes
npm run check         # Formatting, lint, build, API type tests and coverage
```

All tooling is installed as development dependencies and does not add runtime dependencies to the library.

## Evaluator-owned reporters

The runner remains shared. Every built-in evaluator sets a stable `reporter` ID, which is saved on both successful and failed evaluation records. Reporters use those IDs independently of the evaluator's display name. Classification owns its aggregation and interactive matrix rendering in `src/reporters/classification.ts`; the shared HTML layout only composes reporter sections and the case list.

Each built-in has its own exported reporter: `classificationReporter`, `exactMatchReporter`, `containsFactsReporter`, `precisionAtKReporter`, `recallAtKReporter`, `reciprocalRankReporter`, `ndcgReporter`, `schemaReporter`, `citationValidityReporter`, `rubricReporter`, and `pairwiseReporter`. Nonclassification reporters share presentation helpers: numeric scores show a mean, boolean and categorical values show outcome counts, and evaluation errors are counted separately. Errors do not enter score averages. Classification retains its matrix, per-class metrics and case drilldowns.

JSON includes `summaries`, keyed by reporter ID; `classification` remains available at the top level for compatibility. Raw case records remain available even for custom evaluators without a registered reporter. Older records without a reporter ID only get the raw case view, except classification observations, which retain their existing matrix support.

To add a custom score reporter, give the evaluator a matching ID and register the reporter alongside the defaults:

```ts
import { defineConfig, defineEvaluator } from "parafin";
import { defaultEvaluatorReporters, valueReporter } from "parafin/reporters";

export const latency = defineEvaluator<{ milliseconds: number }, number>({
  name: "Response latency",
  reporter: "latency",
  evaluate: (input) => ({ value: input.milliseconds }),
});

// parafin.config.ts
export default defineConfig({
  evaluatorReporters: [...defaultEvaluatorReporters, valueReporter("latency")],
});
```

For specialized presentation, implement `EvaluatorReporter`: `id`, `summarize(report)` returning JSON-serializable data, and `html(summary)` returning an HTML fragment. An optional `script` adds browser interactions. Plugins are trusted application code: escape untrusted content in HTML, and never insert raw dataset text into scripts. The shared document makes summaries available to browser scripts as `summaries[reporterId]`.

`jsonReport(report, reporters)` and `htmlReport(report, title, reporters)` accept the same reporter list as the CLI configuration. An explicit list replaces the defaults; spread `defaultEvaluatorReporters` to extend them. Duplicate IDs fail explicitly. The console reporter continues to show shared execution status.

## Console output

The console reporter groups cases by file and suite, with coloured status symbols, durations and repeat attempts. Failures get a separate detail section including evaluator errors. Evaluators may supply an optional `console(summary)` method to add plain-text metrics; classification shows accuracy, macro F1 and balanced accuracy, while value reporters show score means or outcome counts. The final summary distinguishes failed runs, empty runs and runs containing only skipped/todo cases.

Colour is automatic on terminals and disabled for redirected output. `NO_COLOR` disables automatic colour; `FORCE_COLOR=1` enables it and `FORCE_COLOR=0` disables it. Programmatic callers can explicitly override detection with `consoleReport(report, { color: false })` or `{ color: true }`, and pass `reporters` to select evaluator sections. The final summary uses Node's built-in styling; live progress uses `log-update`, `picocolors`, and `cli-spinners`. Incoming terminal escape sequences are removed from case names and error messages.

When the CLI writes an HTML report, it also writes one HTML file per registered evaluator type used in the run, under `<report-name>-evaluators/`. It prints clickable `file://` URLs for the combined report and each evaluator report after writing them. Each focused report contains only that evaluator's observations; original case outcomes and global run errors remain visible. An evaluator report therefore does not imply an independent pass/fail verdict. Programmatic callers can use `writeEvaluatorReports(output, report, reporters)` from `parafin/reporters` to generate the same files and receive their paths.

### Sequential progress

Tests execute sequentially in registration order, including repeats and awaited hooks. Interactive terminals show an animated spinner, completion bar, elapsed time, current case and outcome counts. Completed cases remain in scrollback. CI, `TERM=dumb`, and redirected output use append-only `[n/total] RUNNING` and completion lines. Aggregate assertions run before `FINISHED`; their failures remain visible in the final summary. Set `progress: false` in configuration to suppress intermediate lines. API consumers can call `run(config, event => ...)` to observe `case:start`, `case:end` and `run:end` events, and use `consoleProgress(event)` from `parafin/reporters` to format them. Case events contain detached snapshots, so observers cannot mutate test results. Observers are synchronous and should not throw. Validation errors before execution are returned in the final report without case events. Cancellation is cooperative: a timed-out callback must honor its signal to stop external work.

Programmatic terminal integrations can use `createProgressDisplay({ stream, interactive, color })` from `parafin/reporters`. Pass its `onEvent` callback to `run`, and call `stop()` in a `finally` block to clear the animation, including when execution throws. `NO_COLOR` disables styling without disabling animation; explicit `color` overrides detection. The spinner remains active during asynchronous setup and final aggregate assertions. Live progress does not introduce concurrency or additional model calls.

The live display keeps the terminal cursor visible, including when interrupted.

### Serve reports locally

```sh
parafin serve reports --port 4173
# Serve only the API evaluation reports from the backend project:
node node_modules/parafin/dist/cli.js serve reports/parafin-api --port 4173
```

This starts a persistent HTTP server on `127.0.0.1` and prints the report index and every generated HTML page as HTTP links. The index lists nested evaluator pages as well as combined reports. The directory defaults to `reports`, and the port defaults to 4173; port 0 selects an available port. Stop with Ctrl+C. Serving existing reports does not rerun evaluations or make model calls.

Only HTML and JSON files inside the selected directory are served. Traversal and symlinks outside it are rejected. Responses disable caching so reloading an existing report shows newly generated contents; restart the server to refresh its index when adding or removing report filenames. Use `serveReports(directory, port)` from `parafin/reporters` for programmatic use; its result exposes `url`, `pages`, and asynchronous `close()`.
