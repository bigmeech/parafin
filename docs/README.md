# Parafin documentation

Parafin is a TypeScript test runner for evaluations. You write familiar `describe`, `it` and `it.each` tests, record evaluator results, assert expectations, and inspect console, JSON and HTML reports.

## Start here

1. [Getting started](getting-started.md): install the local package and run your first evaluation.
2. [Framework concepts](concepts.md): understand tests, observations, assertions, reports and execution order.
3. [Writing simple tests](writing-tests.md): datasets, asynchronous work, hooks and custom evaluators.
4. [Classification tutorial](classification.md): confusion matrices and dataset-level thresholds.
5. [Testing an HTTP API](testing-http-apis.md): exercise a running service without mocks.
6. [Reports and progress](reports.md): inspect results, extend reporters and serve HTML locally.
7. [API reference](api-reference.md): exports, signatures, configuration, built-ins and CLI commands.

The examples target the current 0.1.0 implementation and Node **22.18 or newer**. Parafin is currently an unpublished local package; these instructions do not assume an npm registry release exists. Thresholds in tutorials are illustrative, not production acceptance criteria.

## What Parafin currently supports

- Sequential execution, nested suites, parameterized cases, hooks, repeats and filtering.
- Deterministic evaluators, single-label classification and provider-neutral judge callbacks.
- Per-case assertions and suite-scoped aggregate assertions.
- Live terminal progress, evaluator-owned reports and a loopback report server.

It does not provide parallel workers, retries, snapshots, mocking, a watch mode, automatic judge-model calls, or a Jest-compatible matcher surface. Use the [API reference](api-reference.md) rather than assuming a familiar API exists.
