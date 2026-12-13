# Testing an HTTP API

This tutorial sends requests to a running application and checks its answers. Tests run one after another. Start the application first; Parafin does not start it or create its test data for you.

You need a service whose request and response formats you know. The example below uses an invented `/answer` route, so adapt it to your service.

## Decide what the API should return

The example assumes `POST /answer` accepts `{ question }` and returns `{ answer: string }`. Adapt the route and payload to your application's actual contract. Set `API_BASE_URL` to the service you intend to test; use a dedicated test environment because requests may create data or incur model costs.

Save as `evals/api.eval.ts`:

```ts
import { describe, it, expect } from "@bigmeech/parafin";
import { containsFacts, schema } from "@bigmeech/parafin/evals";

interface AnswerResponse {
  answer: string;
}

const responseShape = schema(
  (value: unknown): value is AnswerResponse =>
    typeof value === "object" &&
    value !== null &&
    "answer" in value &&
    typeof value.answer === "string",
);
const facts = containsFacts();
const baseUrl = process.env.API_BASE_URL ?? "http://localhost:3000";
const cases = [
  {
    id: "office-hours",
    question: "When does the office open?",
    facts: ["09:00"],
  },
  {
    id: "contact",
    question: "What is the support email?",
    facts: ["support@example.test"],
  },
];

describe("Answer API", () => {
  it.each(cases)("$id", async (row, { evaluate, signal }) => {
    const response = await fetch(new URL("/answer", baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: row.question }),
      signal,
    });
    expect(response.status).toBe(200);

    const body: unknown = await response.json();
    const shape = await evaluate(responseShape, body);
    expect(shape.value).toBe(true);

    // Parafin matchers do not narrow TypeScript types.
    if (
      typeof body !== "object" ||
      body === null ||
      !("answer" in body) ||
      typeof body.answer !== "string"
    ) {
      throw new Error("Response did not contain an answer string");
    }

    const coverage = await evaluate(facts, {
      answer: body.answer,
      facts: row.facts,
    });
    expect(coverage.value).toBe(1);
  });
});
```

Seed your service with the expected office hours and contact address first. These are synthetic fixtures, not claims about an existing API. `containsFacts` checks literal, case-sensitive substrings; it does not judge semantic equivalence.

```sh
API_BASE_URL=http://localhost:3000 npx parafin run evals/api.eval.ts --timeout 60000
```

The first case completes, including hooks, before the next starts. Console progress reports the active case and completed outcomes. `--repeat 3` repeats each case three times; it does not retry only failures.

## If the service needs documents first

If your application answers from uploaded documents, upload a test document in `beforeAll`. Wait until the application says it has finished preparing that document before asking questions in `it.each`.

If you need to check readiness repeatedly, set a time limit and pass the hook's `signal` to requests. An upload can succeed before the document is ready to search.

Keep the uploaded document ID and clean up only that fixture in `afterAll`, if your API supports deletion. Give both setup and individual requests suitable timeouts. Each hook and test callback gets its own timeout budget.

## Check the request and the answer separately

Use ordinary assertions for HTTP status and required fields. Use evaluators for properties you want to aggregate and report: facts, citation membership, classification, or retrieval ranking. An assertion throws immediately, so evaluations after a failing status assertion are not recorded.

For citations, assert that the list is nonempty when an answer requires evidence, then evaluate `citationValidity`. That evaluator only checks source-ID membership. It does not prove a source supports a claim, and an empty citation list passes membership validation.

AI answers may change between runs. Use a carefully chosen list of questions with expected answers, and check overall requirements in `afterEval` when appropriate. Keep the results of repeated runs, including failures. A broken request should stay an error; do not replace it with a pretend successful answer.

## Troubleshooting

- Connection refused: confirm the application is running and the URL is correct.
- Timeout: inspect service logs and readiness; increase the budget only when justified.
- Schema failure: inspect the response and update the contract deliberately.
- Low fact coverage: inspect wording and evidence; literal matching may be too strict for the task.
- No evaluator report: ensure the request reached `evaluate` and the corresponding reporter is registered.

Continue with [reports](reports.md) or the [API reference](api-reference.md).
