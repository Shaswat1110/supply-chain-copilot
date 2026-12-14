# Supply Chain Analytics Copilot

Ask questions about orders and deliveries in plain English and get the SQL, the result and a simple chart.

**Status:** pipeline, question-to-SQL, evaluation harness, API and a basic page. Not built yet: document search
(RAG), login and roles, deployment. No accuracy has been measured with a real model yet.

## How it works

1. `pipeline.py` loads the CSVs into DuckDB, cleans them and runs data quality checks.
2. `metrics.toml` defines each business term once.
3. `agent.py` asks a model for SQL and retries once if it fails.
4. `db.py` allows one `SELECT` only, on a read-only database with file access off.
5. `evaluate.py` compares results against the hand-written SQL in `eval/questions.jsonl`.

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
