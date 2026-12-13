# Writing more tests

[Documentation index](README.md) · Prerequisite: [Getting started](getting-started.md)

## Run the same test with several inputs

A list of test inputs is often called a **dataset**. Each item below gives an input and the output we expect. `it.each` creates a separate test for each item.

Save this complete example as `evals/normalization.eval.ts`:

```ts
import { describe, it, expect } from "@bigmeech/parafin";
import { exactMatch } from "@bigmeech/parafin/evals";

const cases = [
  { name: "trim spaces", input: "  hello  ", expected: "hello" },
  { name: "lowercase", input: "HELLO", expected: "hello" },
  { name: "empty", input: "", expected: "" },
];

describe("Normalize input", () => {
  it.each(cases)("$name", async (row, { evaluate }) => {
    const actual = row.input.trim().toLowerCase();
    const result = await evaluate(exactMatch<string>(), {
      expected: row.expected,
      actual,
    });
    expect(result.value).toBe(true);
  });
});
```

Naming templates support `$name` for a direct property, `$#` for the zero-based index, and `%s` for the string form of the row. They do not support nested property expressions. For primitive rows, use `%s`; `$value` is not a special placeholder.

## Check more than one thing about an answer

A case can check both literal facts and citation membership:

```ts
import { it, expect } from "@bigmeech/parafin";
import { containsFacts, citationValidity } from "@bigmeech/parafin/evals";

it("preserves the administrative instruction", async ({ evaluate }) => {
  const answer = "Use form MR-731 and store it in the teal folder.";
  const facts = await evaluate(containsFacts(), {
    answer,
    facts: ["MR-731", "teal folder"],
  });
  expect(facts.value).toBe(1);

  const citations = [{ sourceId: "protocol-1" }];
  expect(citations).toHaveLength(1);
  const references = await evaluate(citationValidity(), {
    citations,
    allowedSourceIds: ["protocol-1"],
  });
  expect(references.value).toBe(true);
});
```

This example runs two checks on a fixed answer. To evaluate your application, replace the fixed answer and citations with its actual output. The fact check searches for exact pieces of text, including letter case. It cannot tell whether different wording means the same thing. Citation membership only checks allowed IDs; it does not prove that a cited passage supports the answer. An empty citation array passes membership, so assert citation presence separately when required.

## Add a custom evaluator

Save as `evals/length.eval.ts`:

```ts
import { defineEvaluator, it, expect } from "@bigmeech/parafin";

const characterCount = defineEvaluator<string, number>({
  name: "Answer length",
  reporter: "answer-length",
  evaluate: (answer) => ({
    value: answer.length,
    explanation: "JavaScript string length in UTF-16 code units",
  }),
});

it("keeps a short response", async ({ evaluate }) => {
  const result = await evaluate(characterCount, "Use the teal folder.");
  expect(result.value).toBeLessThanOrEqual(80);
});
```

`defineEvaluator` preserves types; it does not add validation or make a provider call. A reporter decides how to display the results. Give the evaluator a matching reporter ID and register `valueReporter("answer-length")` if you want its own summary. Unregistered evaluators still appear in raw case details. See [Reports](reports.md).

## Prepare test data with hooks

```ts
import {
  describe,
  beforeAll,
  beforeEach,
  afterAll,
  it,
  expect,
} from "@bigmeech/parafin";

let fixture: { value: number };

describe("Counter fixture", () => {
  beforeAll(() => {
    fixture = { value: 0 };
  });
  beforeEach(() => {
    fixture.value = 0;
  });
  it("increments once", () => {
    fixture.value += 1;
    expect(fixture.value).toBe(1);
  });
  afterAll(() => {
    fixture.value = 0;
  });
});
```

A **fixture** is data or a resource prepared for a test. A **hook** runs before or after tests. Here, `beforeAll` creates the counter and `beforeEach` resets it, so each test starts from the same value.

For real resources, cleanup should still work if setup failed partway through. Hooks can use `await`. Checks recorded during setup may contribute to the results of the test that triggered setup, so record them only if you want them included.

## Focus and repeat

- `it.skip("name", fn)` and `describe.skip("name", fn)` register skipped work.
- `it.todo("name")` records a placeholder.
- `it.only(...)` and `describe.only(...)` focus execution. Prefer `allowOnly: false` in committed configuration. The default rejects focus when `CI` is set.
- `it.skip.each(rows)` and `it.only.each(rows)` parameterize those modes. Use that property order; `it.each(rows).skip` does not exist.
- `--grep "substring"` matches the suite/case name, case-sensitively. It is not a regular expression.
- `--repeat 3` runs each selected active case three times. Every attempt remains in the report.

## Common mistakes

| Symptom                               | Check                                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| Wrong answers still show passed cases | Assert the evaluator's value, or add an aggregate assertion.                     |
| No evaluator summary                  | Call context `evaluate`, and register the matching reporter ID.                  |
| Unresolved promises after a test      | Await work and pass the callback's signal to external operations.                |
| No files discovered                   | Check the include pattern or pass the file explicitly.                           |
| TypeScript errors are missed          | Run TypeScript separately; the runner strips types.                              |
| Expected matcher does not exist       | Use the documented matcher set; there is no `toThrow`, `resolves`, or `rejects`. |
