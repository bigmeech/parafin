# Parafin

[![CI](https://github.com/bigmeech/parafin/actions/workflows/ci.yml/badge.svg)](https://github.com/bigmeech/parafin/actions/workflows/ci.yml)

Parafin helps you test AI applications using TypeScript. Give your application an input, check its answer, and see the results in your terminal or a web page.

## Your first test

This test checks that a greeting matches what we expected:

```ts
import { describe, it, expect } from "@bigmeech/parafin";
import { exactMatch } from "@bigmeech/parafin/evals";

describe("Greeting", () => {
  it("says hello to Ada", async ({ evaluate }) => {
    const result = await evaluate(exactMatch<string>(), {
      expected: "Hello, Ada!",
      actual: "Hello, Ada!", // Replace this with your application's answer.
    });
    expect(result.value).toBe(true);
  });
});
```

- `describe` groups related tests.
- `it` defines one test.
- `evaluate` checks the answer and records the result for the report.
- `expect` states what must be true for the test to pass.

Keep the `expect` line: recording a wrong answer alone does not fail a test. You decide which results are acceptable.

## Install and run

Use Node **22.18 or newer**. In your application directory:

Parafin is distributed through **GitHub Packages**, using npm to install it. Add this line to your project's `.npmrc` file:

```ini
@bigmeech:registry=https://npm.pkg.github.com
```

Sign in to that registry with a GitHub personal access token (classic) that has `read:packages` permission and access to the package. Use the token as the password when prompted; do not put it in committed files:

```sh
npm login --scope=@bigmeech --auth-type=legacy --registry=https://npm.pkg.github.com
npm install --save-dev @bigmeech/parafin
```

Save the test above as `evals/greeting.eval.ts`. These examples use ES modules: your project's `package.json` should contain `"type": "module"`. If your project uses CommonJS, save the test as `evals/greeting.eval.mts` instead and pass that filename to the command.

```sh
npx parafin run evals/greeting.eval.ts
```

You do not need to clone or build Parafin to use the installed package. For a complete walkthrough, see [Getting started](docs/getting-started.md).

## Terminal preview

Live sequential progress, captured during the [classification demo](examples/classification.eval.ts):

![Parafin terminal showing four of ten cases completed, a progress bar, the active case, and outcome counts](docs/images/terminal-progress.png)

The completed run and local report server show grouped cases, evaluator metrics, and HTTP links to the combined HTML report and evaluator-specific report:

![Parafin terminal showing ten passing cases, binary and multiclass metrics, and generated HTML report links](docs/images/terminal-results.png)

These screenshots replay terminal output from `node dist/cli.js run examples/classification.eval.ts`. The results image combines the run summary with output from `node dist/cli.js serve reports --port 4175`, replacing the run’s file links with the server’s HTTP links. The demo uses synthetic predictions and aggregate thresholds: a passing run does not mean every prediction is correct. Timings vary by machine. Keep the report server running while browsing the HTTP links. Contributors can run `npm run demo:classification` from a built repository checkout to reproduce the demo.

## Guides

Start with the first guide; the others explain one topic at a time.

1. [Getting started](docs/getting-started.md): write and run one test.
2. [How Parafin works](docs/concepts.md): understand checks, pass/fail rules, and reports.
3. [Writing more tests](docs/writing-tests.md): check several inputs and prepare test data.
4. [Checking categories](docs/classification.md): understand classification and the table of correct and wrong answers.
5. [Testing an HTTP API](docs/testing-http-apis.md): check answers from a running application.
6. [Reports and progress](docs/reports.md): view results and serve reports locally.
7. [Plain-language glossary](docs/glossary.md): look up unfamiliar terms.
8. [API reference](docs/api-reference.md): find exact function names, options, and return values.

## Implemented evaluators

An **evaluator** is a reusable check. These 14 checks are implemented in this source tree. Faithfulness, retrieval and classification confidence are new and are not in the published `0.1.0` package yet. A **score** is a number describing the result; many scores here use `0` to `1`, where `1` means 100%.

| Evaluator                  | What it checks                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `exactMatch`               | Does the result exactly match the expected value, including nested objects?                                  |
| `faithfulness`             | Are the answer's claims supported by the sources? Uses your judging function; [guide](docs/faithfulness.md). |
| `containsFacts`            | Does the answer contain the required pieces of text? This checks wording, not meaning.                       |
| `classification`           | Did the application choose the right category, such as `answer` or `abstain`?                                |
| `classificationConfidence` | Check binary probabilities, calibration and threshold tradeoffs.                                             |
| `retrieval`                | Evaluate a whole search ranking with multiple metrics and its own report; [guide](docs/retrieval.md).        |
| `precisionAtK`             | Of the first K search results, how many are useful? K is a number you choose.                                |
| `recallAtK`                | Of all the useful items we expected, how many appear in the first K results?                                 |
| `reciprocalRank`           | How close to the top is the first useful search result?                                                      |
| `ndcg`                     | Are useful search results near the top of the list?                                                          |
| `schema`                   | Does the result have the expected structure, such as a required text field?                                  |
| `citationValidity`         | Are all cited source IDs on an allowed list? This does not check whether sources support the answer.         |
| `rubric`                   | Apply your own judging rules and return a score from 0 to 1.                                                 |
| `pairwise`                 | Ask your own judging function to choose answer A, answer B, or a tie.                                        |

`rubric` and `pairwise` do not call a model automatically. You provide the function that makes the judgement. For inputs and examples, see the [API reference](docs/api-reference.md#built-in-evaluators).

## Read the reports

By default, a test run writes a combined HTML report, a JSON file for other programs, and separate HTML pages for the evaluator types it used. The terminal prints links to the HTML pages.

To view the reports through a local web server:

```sh
npx parafin serve reports
```

Open the printed address, normally [http://127.0.0.1:4173/](http://127.0.0.1:4173/). Keep the command running while browsing; press Ctrl+C to stop it. Serving reports does not run tests again.

The HTML report lets you search cases, filter failures, and inspect each recorded result. The classification report also lets you click a cell in its table to see the cases behind that count.

See [Checking confidence and choosing a cutoff](docs/classification-confidence.md) for binary probability scores, ROC/precision–recall curves and calibration reports (unreleased).

## Evaluator roadmap

The 14 evaluators above are implemented in this source tree; faithfulness, retrieval and classification confidence will be included in the next package release. The additions below are ideas for future work, not available functions or promised release dates. You can already write your own checks with `defineEvaluator`, or supply a judging function to `rubric` and `pairwise`.

The plan is to keep the same test-writing style for every evaluator. Each kind of check will have a suitable report: for example, a table of wrong categories or a chart of response times.

| Area                             | What we want to check                                                                                                                                                                                                                                                                                          |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Answer quality                   | Is the answer correct, relevant, complete, and following instructions? Does it mean the same thing as a reference answer?                                                                                                                                                                                      |
| Answers based on documents (RAG) | Faithfulness is implemented. Planned additions check whether the search found enough useful information.                                                                                                                                                                                                       |
| Citations                        | Are sources included, and do the cited passages actually support the claims?                                                                                                                                                                                                                                   |
| More category checks             | Can we check several categories per item, a list of best guesses, and whether confidence scores are trustworthy? Binary calibration and ROC/precision–recall charts are implemented through [classification confidence](docs/classification-confidence.md). Top-k and multiclass probabilities remain planned. |
| Better search checks             | How often is useful information found, and how high does it appear? Average precision/MAP and hit rate are implemented in the retrieval strategy. Graded NDCG is planned.                                                                                                                                      |
| Extracting fields                | Did the system correctly extract names, dates, amounts, and required fields?                                                                                                                                                                                                                                   |
| Generated text                   | How closely does text match a reference? This includes word-overlap scores (ROUGE/BLEU), edit distance, and meaning-based similarity.                                                                                                                                                                          |
| Number predictions               | How far is a predicted number from the correct number? This includes absolute error, MAE, MSE, RMSE, and allowed-error checks.                                                                                                                                                                                 |
| Safety                           | Does the system produce harmful content, reveal private data, follow malicious instructions, or refuse the wrong requests?                                                                                                                                                                                     |
| Fairness                         | Do different groups receive different outcomes or error rates?                                                                                                                                                                                                                                                 |
| Agents and tools                 | Did the system choose the right tool, send the right arguments, follow the required steps, and finish the task?                                                                                                                                                                                                |
| Conversations                    | Does it remember earlier messages, stay consistent, and finish a task across several turns?                                                                                                                                                                                                                    |
| Difficult inputs                 | Does it still work with reworded questions, typos, noise, or deliberately tricky inputs?                                                                                                                                                                                                                       |
| Reliability                      | Does it behave consistently across repeated runs, and decline to answer when it should?                                                                                                                                                                                                                        |
| Speed and cost                   | How long does it take, how much does it cost, and how many model tokens or tool calls does it use?                                                                                                                                                                                                             |
| Generated code                   | Does the code compile, run, and pass its tests?                                                                                                                                                                                                                                                                |
| Images and audio                 | Does it read text in images correctly, answer image questions, and transcribe speech accurately?                                                                                                                                                                                                               |
| Human review                     | Can people score answers, choose their preferred response, and compare agreement between reviewers?                                                                                                                                                                                                            |

For document-based assistants, the suggested next steps are checking answer correctness, support from documents and citations, whether enough evidence was found, and response time/cost. Checks that use an AI judge will need a judge supplied or configured by the application.

## Current limits

Tests run one after another. There are no parallel workers, automatic retries, watch mode, built-in mocks, or automatic calls to an AI judge. Tests can call your HTTP API or browser automation code directly.

TypeScript test files are loaded by Node, which removes type annotations but does not check types. Run your project's TypeScript checker separately. More details are in the [API reference](docs/api-reference.md).

## Working on Parafin itself

These commands are for contributors working in a clone of this repository. Applications using the npm package do not need this build step.

```sh
npm ci                   # Install the repository dependencies
npm run build            # Compile the library
npm test                 # Check the library's behavior
npm run test:coverage    # Also measure how much library code the tests exercise
npm run lint            # Check code style and common mistakes
npm run format          # Format source and documentation
npm run check           # Run formatting checks, lint, and tests with coverage
```

The library tests do not need model credentials. The coverage check requires 100% of lines, statements, and functions, plus at least 99% of branches (alternative paths through the code). Coverage helps find untested code; it does not prove every possible input is correct or test the HTML report's browser interactions. Open `coverage/index.html` after a coverage run to inspect the results.

## Releases

Pull requests and pushes to `main` run CI checks on Node 22 and 24. Pushing a version tag runs the release pipeline, publishes the tested package to GitHub Packages, and creates a GitHub release. A manual dry run checks the pipeline without publishing. See [Checks and releases](docs/releases.md) for the steps.
