# Supply Chain Analytics Copilot

Ask questions about orders and deliveries in plain English and get the SQL, the result and a simple chart.

**Live demo:** https://supply-chain-copilot-fps9.onrender.com (free host: the first load after idle takes about a minute; login is by invitation, so ask me for an account).

**Status:** pipeline, question-to-SQL, document search (RAG), evaluation harness (56 questions), login with three
roles, a React dashboard, Docker and CI. Measured: 50 of 56 questions correct (89%) with Gemini 3.5 Flash-Lite on
the real data, see `eval/RESULTS.md` for the method and caveats. Not done yet: it is not deployed anywhere. It has been run on the real Olist data: 99,441 orders load,
the quality checks pass (one warning: 8 delivered orders have no delivery date, which is in the source data), and all 56 gold
queries return rows.

## How it works

1. `pipeline.py` loads the CSVs into DuckDB, cleans them and runs data quality checks.
2. `metrics.toml` defines each business term once.
3. `agent.py` asks a model for SQL and retries once if it fails.
4. `db.py` allows one `SELECT` only, on a read-only database with file access off.
5. `evaluate.py` compares results against the hand-written SQL in `eval/questions.jsonl`.
6. Questions about policies go to `rag.py` instead: it splits the documents in `src/copilot/knowledge/` by heading,
   ranks sections with BM25, and the model answers from the top 3 with citations. The documents are fictional,
   written for this demo.
7. `auth.py` stores users (scrypt-hashed passwords) and signs login tokens. Roles: **viewer** sees the dashboard,
   **analyst** can also ask questions, **admin** can also manage users and read the question log.
8. `dashboard.py` runs fixed queries for the KPI cards and charts. The React page is in `web/`.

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

Fastest way to try it on made-up data (installs, builds, creates the database, asks you for an admin login and starts the
server): `.\run.ps1`. Use `.\run.ps1 -Real` once the Olist CSVs are in `data\raw`. The steps it runs are below.

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
pytest
cd web; npm install; npm run build; cd ..
```

Build the database, from the real data in `data/raw` or from made-up data:

```powershell
python -m copilot.pipeline
# or
python scripts/make_sample_data.py
python -m copilot.pipeline --raw data/sample
```

Put the model settings in a `.env` file (copy `.env.example`; it is git-ignored), or set them in the shell. Create the first
admin (it asks for the password), then start the app:

```powershell
python -m copilot.auth add admin admin
$env:COPILOT_SECRET = "<a long random string>"
$env:LLM_BASE_URL = "<endpoint ending in /v1>"
$env:LLM_MODEL = "<model name>"
$env:LLM_API_KEY = "<your key, if the endpoint needs one>"
uvicorn copilot.api:app
```

Open http://127.0.0.1:8000. Without `COPILOT_SECRET`, everyone is logged out when the server restarts. Log in as
the admin and add analysts and viewers on the Admin tab. The dashboard works without a model; Ask needs one.

Measure SQL accuracy with `python -m copilot.evaluate`. For frontend work, `npm run dev` in `web/` proxies to the API.

## Docker

```powershell
docker build -t supply-chain-copilot .
docker run -p 8000:8000 -v ${PWD}/data:/app/data -e COPILOT_SECRET=<random> -e COPILOT_ADMIN_USER=admin `
  -e COPILOT_ADMIN_PASSWORD=<8+ characters> -e LLM_BASE_URL=... -e LLM_MODEL=... -e LLM_API_KEY=... supply-chain-copilot
```

`COPILOT_ADMIN_USER` and `COPILOT_ADMIN_PASSWORD` create the first admin only when there are no users yet. The
image has not been built on my machine (no Docker installed); CI builds it on every push.

## Deploying (Render, free)

`render.yaml` describes the service. The image includes a 19 MB cleaned copy of the data (`deploy/olist.duckdb`, see
`deploy/NOTICE.md` for the licence and credit).

1. Push the repository to GitHub.
2. On render.com choose New, then Blueprint, and pick the repository.
3. When asked, enter `COPILOT_ADMIN_PASSWORD` (8+ characters) and `LLM_API_KEY`.

The free plan sleeps after 15 minutes without traffic and takes about a minute to wake, and its disk is wiped on every
restart. The admin account is recreated from the environment on each start; other users and the question log are lost.
Other hosts that run a container work too: set the same variables and expose the port in `PORT`.

## Limits

- Logins are rate limited per username in memory, so the limit resets on restart and is per server process.
- The model sees the schema and your question, and its SQL runs read-only, but a wrong answer can still look
  convincing. Check the SQL shown with each answer.

## Credits

Data: [Olist Brazilian E-Commerce Public Dataset](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), CC BY-NC-SA 4.0.
