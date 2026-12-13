# Reports and progress

Parafin shows the same test results in three ways:

- **Console:** progress and a summary in your terminal.
- **HTML:** a web page you can read in a browser.
- **JSON:** saved data that another program can read.

Each type of check can have its own report view. Category checks show a table of correct and wrong choices, called a confusion matrix. Number-based checks can show an average score.

## Configure output

Save as `parafin.config.ts`:

```ts
import { defineConfig } from "@bigmeech/parafin";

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

Progress is on by default when console output is selected. In a terminal, you see a spinner, progress bar, time spent and result counts. Automated build systems and saved logs use separate lines instead of redrawing the screen. Set `progress: false` to keep the final summary without progress updates.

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

## Optional: display a custom check

A reporter controls how a check appears in the report. Give your custom check a `reporter` name and register the same name in the configuration. The built-in `valueReporter` shows an average for numbers or counts for other values:

```ts
import { defineConfig, defineEvaluator } from "@bigmeech/parafin";
import {
  defaultEvaluatorReporters,
  valueReporter,
} from "@bigmeech/parafin/reporters";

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

## Optional: create reports from your own code

`run()` returns data; it does not write files or start a server. Use `htmlReport`, `jsonReport`, `writeReport`, and `writeEvaluatorReports` from `@bigmeech/parafin/reporters`. `serveReports(directory, port)` returns a URL, page paths and an asynchronous `close()` method.

For custom progress, pass a callback as the second argument to `run`. `createProgressDisplay()` supplies `onEvent` and `stop`; call `stop` in a `finally` block to release its timer and finish terminal rendering.

See the [API reference](api-reference.md) for signatures.
