# Plain-language glossary

[Documentation index](README.md)

You do not need to memorize these words. Use this page when a report or guide uses an unfamiliar term.

## Writing tests

| Term                 | Meaning                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------ |
| Evaluation / eval    | A check of how well your application performs a task                                       |
| Evaluator            | A reusable function that checks something and returns a result                             |
| Assertion            | A rule that must be satisfied for the test to pass, written with `expect`                  |
| Test case            | One named test                                                                             |
| Suite                | A group of tests, created with `describe`                                                  |
| Dataset              | A list of examples to test                                                                 |
| Expected / reference | The correct answer or information supplied by the test author                              |
| Actual / predicted   | What your application returned                                                             |
| Observation          | One recorded evaluator result                                                              |
| Score / metric       | A number describing a result, such as the fraction of correct answers                      |
| Threshold            | The boundary you choose for a pass, such as “at least 0.9” (90%)                           |
| Aggregate            | Combined across several results; for example, overall accuracy                             |
| Fixture              | Data or a resource prepared for a test                                                     |
| Hook                 | A function that runs before or after tests, such as `beforeAll`                            |
| Reporter             | Code that turns recorded results into terminal output or a report page                     |
| Deterministic        | Gives the same result each time for the same input                                         |
| Judge                | A function or person that assesses an answer; it can use an AI model, but does not have to |
| Rubric               | The rules a judge uses, such as “complete, correct, and easy to understand”                |
| Pairwise             | Comparing two answers and choosing A, B, or a tie                                          |
| Schema               | The required shape of data, such as an object with an `answer` string                      |

## Checking categories

| Term             | Meaning                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| Classification   | Choosing a category, such as “spam” or “not spam”                                                 |
| Label / class    | The name of a category                                                                            |
| Binary           | Two possible categories                                                                           |
| Multiclass       | Three or more possible categories                                                                 |
| Single-label     | Each item gets exactly one category                                                               |
| Multilabel       | An item can belong to several categories; not built into Parafin yet                              |
| Positive label   | The category you focus on when calculating the extra two-category scores; it does not mean “good” |
| Confusion matrix | A table counting which categories were correct and which were mistaken for another                |
| Accuracy         | The fraction of all category choices that were correct                                            |
| Precision        | Of the items placed in a category, how many really belonged there?                                |
| Recall           | Of the items that belonged in a category, how many did the system find?                           |
| F1               | A score combining precision and recall; high scores require both to be high                       |
| Support          | How many test examples actually belong to a category                                              |
| Macro average    | Average category scores with each category given equal weight                                     |
| Weighted average | Average category scores with more weight given to categories that have more examples              |
| Micro average    | Combine the categories' counts before calculating the score                                       |
| `null` score     | Not enough applicable data to calculate the score; not the same as zero                           |

The [classification tutorial](classification.md) explains these using four examples, including the TP, FP, FN and TN abbreviations.

## Search and document-based answers

| Term                | Meaning                                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Retrieval           | Searching for information the application can use                                                                |
| Relevant            | Useful for the question being asked                                                                              |
| Rank                | Position in a search result list; rank 1 is the first result                                                     |
| K / top K           | How many results to inspect; top 5 means the first five results                                                  |
| RAG                 | Retrieval-augmented generation: find relevant information, then give it to an AI model to help answer a question |
| Context             | Information supplied to the model along with the question                                                        |
| Grounded / faithful | Supported by the supplied information rather than adding unsupported claims                                      |
| Citation            | A reference to a source used in an answer                                                                        |
| Abstain             | Decline to answer, for example because there is not enough information                                           |

## A small search example

Suppose the useful documents are `A`, `B`, and `C`. Your search returns `X`, `A`, and `B`, in that order. You check the first three results, so `k = 3`.

- **Precision at K** asks how many of those three results are useful. Two are useful: `2 / 3`.
- **Recall at K** asks how many of the three useful documents were found. Two were found: `2 / 3`. Document C was missed.
- **Reciprocal rank** looks at the first useful result. A is second, so the score is `1 / 2 = 0.5`. Finding a useful result first would score `1`.
- **NDCG** rewards useful results appearing earlier in the list. You do not need to calculate it by hand. In the current evaluator, each document is either useful or not; different degrees of usefulness are a proposed addition.

For these checks, you supply the useful document IDs in `relevantIds` and the actual search results in `retrievedIds`. Parafin does not decide which documents are useful for you.

## Speed, cost, and future features

| Term                         | Meaning                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| Latency                      | How long a response takes                                                                                |
| Token                        | A unit of text processed by a model; providers often use token counts for limits and pricing             |
| Calibration                  | Whether a system's confidence matches how often it is actually right                                     |
| ROC / precision-recall curve | Charts showing how changing a decision cutoff changes the kinds of mistakes made                         |
| Average precision / MAP      | Scores rewarding useful search results near the top; MAP averages across queries                         |
| ROUGE / BLEU                 | Scores based on text overlap with reference answers; overlap alone does not prove an answer is correct   |
| Embedding similarity         | Compare numerical representations of text to estimate similarity in meaning                              |
| Edit distance                | How many edits are needed to turn one piece of text into another                                         |
| MAE                          | Mean absolute error: average size of number-prediction errors                                            |
| MSE / RMSE                   | Number-prediction error scores that give larger mistakes more weight; RMSE returns to the original units |
| OCR                          | Reading text from an image                                                                               |
| Trajectory                   | The sequence of steps or tool calls an agent takes                                                       |

These glossary entries explain terms in the roadmap. They do not mean the related evaluator is implemented. Check the [implemented evaluators](../README.md#implemented-evaluators) list for availability.
