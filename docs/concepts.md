# How Parafin works

[Documentation index](README.md)

Imagine an assistant that answers questions about a company handbook. You ask, “When does the office open?” You expect “09:00”. Parafin helps you check the answer and keep a record of the result.

## Four things happen in a test

1. **Get an answer.** Call your application, or use a fixed value while learning.
2. **Check it.** An evaluator compares the answer with a rule or expected result.
3. **Decide if it passes.** An assertion says what result you require.
4. **Read the report.** See which tests passed and what each check found.

```text
Your input → Your application's answer → A check → A pass/fail rule
                                           ↓
                                      Saved in a report
```

An **evaluator** is a reusable check, such as “does this text match?” An **assertion** is a requirement, such as “the result must be true”. A **reporter** turns the saved results into terminal output, JSON, or a web page.

## Recording a result is different from requiring a pass

Suppose a check finds 2 of the 5 facts you expected. It returns `0.4`, meaning 40%. Parafin records that score.

That alone does not fail the test. You might require all five facts, or you might be measuring the system before choosing a passing rule. An `expect` call makes the requirement explicit:

```ts
import { it, expect } from "@bigmeech/parafin";
import { containsFacts } from "@bigmeech/parafin/evals";

it("includes both instructions", async ({ evaluate }) => {
  const result = await evaluate(containsFacts(), {
    answer: "Sign the form and email support.",
    facts: ["Sign the form", "email support"],
  });
  expect(result.value).toBe(1); // Require both pieces of text: 100%.
});
```

Call the `evaluate` supplied to the test, as above, so the result appears in the report. Calling an evaluator's own method directly does not record it.

## Groups and individual tests

- `describe("name", ...)` groups related tests. A group is also called a **suite**.
- `it("name", ...)` defines one test, also called a **case**.
- `it.each(rows)` creates one test for each item in a list. That list is often called a **dataset**.

Parafin first reads the test files, then runs their tests. Keep `describe` callbacks synchronous: put work that needs `await` inside a test or a setup hook.

Files are read in sorted path order. Tests then run one after another in the order they were registered. With `repeat: 3`, each test runs three times before the next test starts. Repeats keep every result; they do not hide an earlier failure.

If you use `Promise.all` inside a test, those operations can still overlap. Await requests individually if they must happen in order.

## What the results mean

| Result    | Plain meaning                                                              |
| --------- | -------------------------------------------------------------------------- |
| `passed`  | The test finished and its pass/fail rules were satisfied.                  |
| `failed`  | A Parafin `expect` requirement was not satisfied.                          |
| `error`   | Something prevented normal execution, such as a failed request or timeout. |
| `skipped` | The test was intentionally left out of this run.                           |
| `todo`    | The test has a name but has not been written yet.                          |

A wrong answer and a broken connection are different problems. Keeping them separate helps you see whether to investigate answer quality or the application itself.

Use Parafin's `expect` for pass/fail rules. Errors from another assertion library may show as `error` instead of `failed`. Results already recorded remain in the report if a later check fails. Catching an evaluator error does not remove it from the report or make the test pass.

## Preparing and cleaning up

A **hook** is a function that runs at a particular point around your tests:

| Hook         | When it runs                            | Example use                       |
| ------------ | --------------------------------------- | --------------------------------- |
| `beforeAll`  | Once before a group's first active test | Upload a test document            |
| `beforeEach` | Before each test                        | Reset temporary data              |
| `afterEach`  | After each test                         | Clear data created by that test   |
| `afterAll`   | After the tests                         | Delete the uploaded test document |
| `afterEval`  | After tests and cleanup                 | Check the overall results         |

In nested groups, outer setup runs before inner setup. Cleanup runs in the opposite direction. Make cleanup safe even if setup only partly completed.

## Checking the whole set of answers

Sometimes every answer must be correct. Put an `expect` in each test for that rule.

Sometimes you want a rule about the whole run, such as “at least 9 out of 10 category choices must be correct”. Use `afterEval` to inspect all the results in that group and its nested groups. This is called an **aggregate check**: a check across multiple answers.

`afterEval` gets a copy of the report, not something you can edit to change results. It runs only for groups that were started. If its rule fails, the overall run fails even if the individual test rows show `passed`. Check that the expected number of answers was recorded as well: missing answers should not make a system look better.

See [Checking categories](classification.md) for a complete example.

## How long a test can run

A **timeout** is the longest Parafin will wait for a callback. The default is 30 seconds. Each test and each hook gets its own time limit; this is not a limit for the entire run.

Callbacks receive a `signal`. Pass it to operations such as `fetch` so they can stop when the callback ends or times out. Work that ignores the signal may keep running. Always await work started by a test.

## How reports choose what to show

An evaluator can name the reporter that should display its results. Category checks use a table of correct and wrong choices. A numerical check can show an average score.

Give different experiments different names so their results stay separate. Reporters display measurements; they do not choose your passing rules.

Continue with [Writing more tests](writing-tests.md), or use the [API reference](api-reference.md) for exact behavior.
