# Supply Chain Analytics Copilot

Ask questions about orders and deliveries in plain English and get the SQL, the result and a simple chart.

**Status:** pipeline, question-to-SQL, document search (RAG), evaluation harness, API and a basic page. Not built
yet: login and roles, deployment. No accuracy has been measured with a real model yet.

## How it works

1. `pipeline.py` loads the CSVs into DuckDB, cleans them and runs data quality checks.
2. `metrics.toml` defines each business term once.
3. `agent.py` asks a model for SQL and retries once if it fails.
4. `db.py` allows one `SELECT` only, on a read-only database with file access off.
5. `evaluate.py` compares results against the hand-written SQL in `eval/questions.jsonl`.
6. Questions about policies go to `rag.py` instead: it splits the documents in `src/copilot/knowledge/` by heading,
   ranks sections with BM25, and the model answers from the top 3 with citations. The documents are fictional,
   written for this demo.

## Document search results

`python -m copilot.evaluate_docs` checks search alone on 14 questions (no model needed). Current baseline with
keyword search: **9/14 correct at rank 1, 12/14 in the top 3**. The misses are wording mismatches, such as
"postage" vs "shipping" and "dispute" vs "appeal". Next step: add embeddings and combine them with BM25, then
re-measure. The documents and questions were written by the same person, so treat the numbers as a baseline, not
a benchmark.

## Data

[Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce).
Unzip the CSV files into `data/raw/`. The data is not included here; check its licence on the dataset page.

## Run

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
python -m copilot.pipeline
pytest
```

Without the dataset, try it on made-up data:

```powershell
python scripts/make_sample_data.py
python -m copilot.pipeline --raw data/sample
```

Choose any OpenAI-compatible model endpoint, then start the app or the evaluation:

```powershell
$env:LLM_BASE_URL = "<endpoint ending in /v1>"
$env:LLM_MODEL = "<model name>"
$env:LLM_API_KEY = "<your key, if the endpoint needs one>"
uvicorn copilot.api:app
python -m copilot.evaluate
```
