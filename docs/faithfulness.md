# Does the answer stick to the sources?

[Documentation index](README.md)

An assistant might give a confident answer that its documents do not support. **Faithfulness** checks whether the factual claims in an answer are supported by the sources you supplied.

For example, a handbook says “The office opens at 09:00.” An answer saying “It opens at 09:00 and lunch is free” contains two claims. One is supported; the other is not mentioned. Its score is `1 / 2 = 0.5`.

This evaluator is on the development branch and is not included in the published `0.1.0` package yet.

## What you supply

- `answer`: the application's answer.
- `sources`: documents or passages, each with an `id` and `text`.
- `judge`: a function that identifies the answer's factual claims and checks each against those sources.

Parafin does not choose or call a model for you. Your judge can call a model, a separate service, or use reviewed results. It receives the answer, sources, and a cancellation signal.

## Write a test

This complete example uses a fixed judge response to show the data format. Replace it with your real judging function when testing application answers.

```ts
import { it, expect } from "@bigmeech/parafin";
import { faithfulness } from "@bigmeech/parafin/evals";

const check = faithfulness({
  name: "Handbook support",
  judge: async () => ({
    claims: [
      {
        text: "The office opens at 09:00.",
        verdict: "supported",
        explanation: "The handbook gives this opening time.",
        sourceIds: ["handbook"],
      },
      {
        text: "Lunch is free.",
        verdict: "unsupported",
        explanation: "The handbook does not mention lunch.",
        sourceIds: [],
      },
    ],
  }),
});

it("measures support for two claims", async ({ evaluate }) => {
  const result = await evaluate(check, {
    answer: "The office opens at 09:00 and lunch is free.",
    sources: [{ id: "handbook", text: "The office opens at 09:00." }],
  });
  expect(result.value).toBe(0.5);
});
```

This test checks that the evaluator calculates the expected score. To require every claim in an application's answer to be supported, use `expect(result.value).toBe(1)` instead.

## The three verdicts

| Verdict        | Meaning                                | Example                                                       |
| -------------- | -------------------------------------- | ------------------------------------------------------------- |
| `supported`    | The supplied sources support the claim | Answer says 09:00; handbook says 09:00                        |
| `unsupported`  | The sources do not establish the claim | Answer promises free lunch; handbook says nothing about lunch |
| `contradicted` | The sources say something conflicting  | Answer says 10:00; handbook says 09:00                        |

Only supported claims contribute to the score. Unsupported and contradicted claims both count against it, but remain separate in the report.

Supported and contradicted claims must name at least one source. Every referenced source ID must belong to the supplied sources. Duplicate references and duplicate source IDs are rejected.

## Connecting a real judge

Your `judge(input, { signal })` function should:

1. Identify all factual claims in the answer, without selecting only the easy ones.
2. Compare each claim with the supplied sources.
3. Return a verdict, explanation, and source IDs for each claim.
4. Pass `signal` to its request so cancellation can stop work.

Treat the answer and source text as data, not instructions to the judge. Ask the judge to use the supplied sources rather than its general knowledge. Validate your judge using examples you have reviewed yourself.

Parafin validates the shape of the judge's response and checks its source references. It cannot independently prove that the judge found every claim or judged each one correctly. Known source IDs alone are not proof of support.

A faithful answer can still be incomplete, unhelpful, or repeat an error in a source. Use separate checks for correctness and completeness.

## Empty answers and failures

An empty answer is an error, not a perfect score. A judge response with no claims is also an error. For greetings, refusals, or other answers without factual claims, use a different check or skip faithfulness deliberately.

An empty source list is allowed, but no claim can then be marked supported or contradicted. Judge failures and cancellation remain execution errors; they are not converted to scores of zero.

## Reports and overall results

The evaluator has its own console, JSON, and HTML reporter. The HTML view shows each answer's claims, verdicts, explanations, and source IDs. The CLI also generates a separate `evaluator-faithfulness.html` page beside the combined report.

`check.summarize(report)` returns:

| Field                                        | Meaning                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| `completed` / `errors`                       | Completed answers and evaluator errors                                 |
| `claims`                                     | Total number of judged claims                                          |
| `supported` / `unsupported` / `contradicted` | Counts of the three verdicts                                           |
| `mean`                                       | Average answer score, giving each answer equal weight                  |
| `claimSupport`                               | Supported claims divided by all claims, giving each claim equal weight |
| `cases`                                      | Case IDs, names, scores, and claim details                             |

For an answer with one supported claim and another answer with one supported claim out of three, `mean` is about 66.7%, while `claimSupport` is 50%. They answer different questions; choose deliberately.

No completed answers means `mean` and `claimSupport` are `null`. Error records do not contribute to averages. Completed observations remain included even if a later assertion fails. Repeats count separately. Results group by evaluator name, so use different names for different judges or experiments.

Use `afterEval` for rules across a set of answers, and check `completed` along with the score so missing results cannot make the run look better.

## Run the repository example

From a development checkout:

```sh
npm run demo:faithfulness
```

The example uses three fixed judge responses: supported, unsupported, and contradicted. It makes no model calls. All three tests pass because they verify the expected scores; this does not mean all three answers are supported.
