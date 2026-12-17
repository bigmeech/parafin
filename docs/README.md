# Learn Parafin

Parafin helps you check whether your application gives good answers. You write TypeScript tests, run them, and get a report showing what worked and what did not.

An **evaluation** (often shortened to **eval**) is a check of how well something works.

## Where to start

1. [Getting started](getting-started.md): write and run your first test.
2. [How Parafin works](concepts.md): learn the difference between recording an answer and deciding whether it passes.
3. [Writing more tests](writing-tests.md): check a list of inputs and prepare data before a test.
4. [Checking categories](classification.md): count correct and wrong category choices, then read a confusion matrix.
5. [Testing an HTTP API](testing-http-apis.md): test answers from a running service.
6. [Reports and progress](reports.md): see results in the terminal and browser.
7. [Plain-language glossary](glossary.md): look up unfamiliar words.
8. [API reference](api-reference.md): look up function names, options, and returned values.

[Checking support from sources](faithfulness.md) covers the new faithfulness evaluator.

[Testing search results](retrieval.md) covers the complete retrieval strategy and its report.

For contributors, [Checks and releases](releases.md) explains CI and publishing.

Start with one test and one rule. You can add more checks once that works.

## Before you begin

Use Node **22.18 or newer**. Follow [Getting started](getting-started.md) to connect npm to GitHub Packages, then install with `npm install --save-dev @bigmeech/parafin`. These guides assume you are using the npm package; you do not need to clone or build the library.

The example scores and passing rules are there to explain the library. Choose your own rules based on what your application needs to do.

Parafin runs tests one after another. It can check exact answers, categories, search results, and rules you supply yourself. It does not automatically connect to an AI model. See the [README](../README.md#current-limits) for current limits.

- [Checking confidence and choosing a cutoff](classification-confidence.md): probability quality, curves and threshold comparisons.
