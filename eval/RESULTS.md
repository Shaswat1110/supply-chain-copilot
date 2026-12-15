# SQL accuracy results

Metric: execution accuracy. A question passes when the model's SQL returns the same rows as the hand-written SQL in
`questions.jsonl` (column names and order ignored; a month label and the first day of that month count as equal).
Data: the real Olist dataset (99,441 orders). Model: `gemini-3.5-flash-lite` through Google AI Studio's free tier.

| Run | Correct | What changed |
|---|---|---|
| 1 | 44 / 56 (79%) | Baseline. 4 misses were unreadable replies (the model escaped every quote); the rest were wrong SQL or ambiguous questions. |
| 2 | 50 / 56 (89%) | Reply parser accepts escaped quotes, one retry on unreadable replies, three rules added to the prompt (no status filters unless asked, no direct item-to-payment joins, return the ranking measure), scorer treats month labels as dates. |

Gold changes made between the runs, both because the original was a poor question, not to match the model:
a late-rate-by-month query now skips months with no delivered orders (their rate is NULL), and "lowest average review
score" now requires at least 30 reviews, because dozens of sellers tie at 1.0.

## Run 2 misses

Wrong SQL: "orders delivered" used `delivered_at is not null` (96,470) instead of `order_status = 'delivered'` (96,478);
"sellers with the most late orders" counted order-item rows, not distinct orders.

Ambiguous wording, where the model made a different but defensible choice: whether canceled orders count as "items
sold" or "made a sale", whether months with no delivered orders appear in a late-rate table, and whether the freight
share is measured over all payments or only orders that have items.

## Caveats

- One run per row. The model is not fully deterministic at temperature 0: a question passed in run 1 and failed in run 2.
- The prompt changes were chosen after seeing run 1's failures on this same set, so run 2 is optimistic. A fair
  number needs new questions that were never used while tuning.
- The author of the gold SQL also wrote the questions.
