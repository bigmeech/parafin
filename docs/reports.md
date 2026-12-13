# Reports and progress

Parafin produces console, JSON and standalone HTML reports from the same recorded run. Evaluator reporters own their summaries and specialized presentation; classification adds confusion matrices, while scalar evaluators summarize scores.

## Configure output

Save as `parafin.config.ts`:

```ts
import { defineConfig } from "parafin";

export default defineConfig({
  include: ["evals/**/*.eval.ts"],
  progress: true,
  reporters: [
    ["console"],
    ["json", { output: "reports/evaluation.json" }],
    ["html", { output: "reports/evaluation.html", title: "Assistant quality" }],
  ],
});
```

The console reporter enables progress by default. Interactive terminals show a spinner, progress bar, elapsed time and outcome counts. CI and noninteractive streams use append-only lines. Set `progress: false` to keep the final summary without progress updates.

The HTML output includes searchable cases, status filters, observations and errors. Classification matrix cells filter the associated cases. JSON preserves raw cases and adds a `summaries` object keyed by reporter ID; `classification` is also retained as a top-level compatibility field.

## One page per evaluator type

Writing an HTML report from the CLI also creates a sibling directory:

```text
reports/
  evaluation.html
  evaluation.json
  evaluation-evaluators/
    evaluator-classification.html
    evaluator-exact-match.html
```

Only evaluator types used in the run receive pages. Multiple named classification evaluators share the classification page, with separate matrix groups. The console prints links to generated pages.

Focused pages filter observations but preserve **original case outcomes** and run-level errors. If a case failed a different assertion, it remains failed on a focused page. These are views of the same run, not independently recomputed verdicts.

## Serve pages locally

```sh
npx parafin serve reports --port 4173
```

Open [the report index](http://127.0.0.1:4173/). The command prints HTTP links to the discovered HTML reports, including evaluator pages. Keep it running while browsing; press Ctrl+C to stop it.

The default directory is `reports` and the default port is `4173`. Port `0` requests an available port. The server binds to `127.0.0.1`, serves HTML and JSON, and supports GET and HEAD. It does not expose arbitrary project files.

Report contents are read on request. The page index is discovered at startup: restart the server when new report filenames are added. Running tests and serving reports are separate commands; there is no `run --serve` flag. Test runs print file links; the server prints HTTP links.

## Add a reporter for a custom evaluator

Give your evaluator a stable `reporter` ID and register a matching reporter. The built-in `valueReporter` handles numeric means and categorical counts:

```ts
import { defineConfig, defineEvaluator } from "parafin";
import { defaultEvaluatorReporters, valueReporter } from "parafin/reporters";

export const answerLength = defineEvaluator<string, number>({
  name: "Answer length",
  reporter: "answer-length",
  evaluate(answer) {
    return { value: answer.length };
  },
});

export default defineConfig({
  evaluatorReporters: [
    ...defaultEvaluatorReporters,
    valueReporter("answer-length"),
  ],
});
```

`evaluatorReporters` replaces the defaults, so spread the defaults when extending. IDs must be unique. Display names distinguish evaluator instances within a reporter; the stable ID selects the report implementation.

For specialized output, implement `EvaluatorReporter` with `id`, `summarize(report)`, `html(summary)`, and optionally `console(summary)` and `script`. Return JSON-serializable summaries. Custom HTML and scripts are trusted code: escape untrusted text yourself. Missing reporter registration does not remove raw evaluation records, but no specialized summary or focused page is generated for that ID.

## Programmatic output

`run()` returns data; it does not write files or start a server. Use `htmlReport`, `jsonReport`, `writeReport`, and `writeEvaluatorReports` from `parafin/reporters`. `serveReports(directory, port)` returns a URL, page paths and an asynchronous `close()` method.

For custom progress, pass a callback as the second argument to `run`. `createProgressDisplay()` supplies `onEvent` and `stop`; call `stop` in a `finally` block to release its timer and finish terminal rendering.

See the [API reference](api-reference.md) for signatures.
