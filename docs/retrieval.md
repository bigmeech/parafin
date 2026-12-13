# Testing search results

[Documentation index](README.md)

Before an assistant can answer from documents, it needs to find the right documents. The retrieval strategy checks those search results. It does not call a model or judge the final answer.

Give it a question, the document IDs returned by your search in order, and the IDs you know are useful. It calculates several scores and creates a report showing useful results, irrelevant results, and useful documents that were missed.

This strategy is new and is not included in the published `0.1.0` package yet. The existing `precisionAtK`, `recallAtK`, `reciprocalRank`, and `ndcg` checks remain available without changes.

## Write a test

```ts
import { describe, it, afterEval, expect } from "@bigmeech/parafin";
import { retrieval } from "@bigmeech/parafin/evals";

const search = retrieval({ name: "Handbook search", k: [1, 3, 5] });
const queries = [
  {
    query: "When are we open and who can I contact?",
    retrievedIds: ["general", "hours", "contact"],
    relevantIds: ["hours", "contact"],
  },
  {
    query: "Where is the leave policy?",
    retrievedIds: ["leave-policy"],
    relevantIds: ["leave-policy"],
  },
];

describe("Search", () => {
  it.each(queries)("$query", async (row, { evaluate }) => {
    const result = await evaluate(search, row);
    const topThree = result.value.atK.find((score) => score.k === 3)!;
    expect(topThree.recall).toBe(1);
  });

  afterEval(({ report }) => {
    const summary = search.summarize(report);
    expect(summary.completed).toBe(queries.length);
    expect(summary.errors).toBe(0);
    expect(summary.mrr).toBeGreaterThanOrEqual(0.75);
  });
});
```

These are fixed example rankings. In your application test, call your search API and place the returned IDs in `retrievedIds`, preserving their order. Decide `relevantIds` independently; copying the returned IDs would make the test meaningless.

`k: [1, 3, 5]` means “check the first result, the first three results, and the first five results”. The evaluator returns a set of scores rather than one overall pass/fail score. Your assertions choose the requirements that matter.

## What the scores mean

For the first query above, the search returns `general`, `hours`, then `contact`. Only the last two are useful.

| Score               | Question it answers                                                    | Result at K = 3                                           |
| ------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------- |
| Precision@K         | How many of the first K results are useful?                            | 2 of 3: about 66.7%                                       |
| Recall@K            | How many of the known useful documents did we find?                    | 2 of 2: 100%                                              |
| Hit rate@K          | Did we find at least one useful document?                              | Yes: 1                                                    |
| Reciprocal rank@K   | How close to the top is the first useful document?                     | First useful result is second: 1/2                        |
| Average precision@K | Are useful documents appearing early, with few gaps?                   | Average of precision at the useful ranks: (1/2 + 2/3) / 2 |
| NDCG@K              | How good is the ordering compared with putting useful documents first? | Below 100%, because an irrelevant document is first       |

Scores range from 0 to 1. The report displays them as percentages. A higher score is better under these definitions, but the scores measure different things.

If K is 5 but only three documents are returned, precision still divides by 5. The two missing positions count as misses. Recall still divides by the number of known useful documents.

### MRR and MAP

**MRR** is the average reciprocal rank across queries. **MAP** is the average of each query's average precision. The top-level summary fields use the entire ranking you supplied, even if it is longer than your largest K. “Entire ranking” means the results provided to the evaluator, not every document in your search index.

The per-cutoff rows also report `mrr` and `map`, limited to that K. Missing relevant documents contribute zero to average precision. Both full-ranking AP and AP@K divide by the total number of known relevant documents, not just the number retrieved or `min(K, relevant count)`.

These conventions matter when comparing with other tools. Background on ranked-retrieval evaluation is available in the [Stanford information retrieval text](https://nlp.stanford.edu/IR-book/html/htmledition/evaluation-of-ranked-retrieval-results-1.html).

## Empty results, missing references, and errors

- An empty result list is a valid search outcome. All its scores are zero, and it contributes to the averages.
- An empty list of known relevant documents is rejected. The strategy requires a query with at least one known useful document. Handle questions with no answer using a separate test.
- Repeated retrieved IDs are rejected because duplicates could inflate scores.
- Repeated relevant IDs are counted once.
- IDs absent from `relevantIds` are treated as not relevant. Your reference list needs to be accurate and complete enough for the comparison.
- IDs and query text must be nonempty strings. Cutoffs must be distinct positive safe integers; they are sorted in ascending order.
- A failed request or invalid input is an execution error, not a zero-scoring ranking. Check `completed` and `errors` alongside average scores.

Relevance is binary: a document is either useful or not. This version does not accept relevance grades or model-generated judgements.

## Read the report

The dedicated retrieval page includes:

- MRR and MAP for the full supplied rankings.
- A table of average scores at each cutoff, plus recall bars.
- The number of completed queries, errors, and empty rankings.
- An expandable section for each query with its ranked document IDs.
- Useful documents missing from the full ranking and from each top-K result set.

The CLI writes `evaluator-retrieval.html` in the evaluator report directory and prints its link. Use `npx parafin serve reports` to serve it locally.

Each completed query attempt has equal weight. Repeated attempts count separately. Results recorded before a failed assertion remain included. Errors are counted but excluded from the averages. With no completed queries, average scores are `null`, not zero.

Use distinct evaluator names for different search systems or experiments. Reusing one name with different cutoff lists is rejected instead of silently mixing incompatible results. An error-only group has no cutoff rows unless you use the evaluator's `summarize` method, which knows its configured cutoffs.

## API at a glance

`retrieval({ name?, k? })` defaults to name `retrieval` and cutoffs `[1, 3, 5, 10]`.

`result.value` contains:

- `reciprocalRank` and `averagePrecision` for the full supplied ranking.
- `atK`: rows with `k`, `precision`, `recall`, `hitRate`, `reciprocalRank`, `averagePrecision`, and `ndcg`.

`search.summarize(report)` contains:

- `name`, `k`, `completed`, `errors`, and `emptyResults`.
- `mrr` and `map` for full rankings.
- `atK`: average `precision`, `recall`, `hitRate`, `mrr`, `map`, and `ndcg` at each K.
- `cases`: case IDs/names, query text, retrieved/relevant IDs, missed relevant IDs, and per-query metrics.

`retrievalSummaries(report)` returns all named groups. It recalculates metrics from saved ranking details rather than trusting stored score values. `result.retrieval` contains those details for JSON reporting.

## Run the repository demo

```sh
npm run demo:retrieval
```

The demo includes an empty search result and uses an illustrative overall passing rule. It makes no network requests. Replace the fixed rankings with real search output to evaluate your application.
