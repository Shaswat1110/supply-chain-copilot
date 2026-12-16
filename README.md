# Supply Chain Analytics Copilot

Ask questions about orders and deliveries in plain English. The copilot writes the SQL, runs it on a read-only
database, and shows you the query, the numbers and a chart. Questions about policies are answered from documents,
with citations.

**Live demo:** https://supply-chain-copilot-fps9.onrender.com
The free host sleeps when idle, so the first load can take about a minute.

**Try it**

Click **Try the demo (no login)** on the login page. It opens the dashboard and the Ask page right away. Or log in:

| Role | Username | Password | Can do |
|---|---|---|---|
| Analyst | `user` | `user@123` | Dashboard, and ask questions |
| Viewer | `viewer` | `viewer123` | Dashboard only |

There is no admin login here: the admin controls users, so that one stays private.
Good first questions: *Which 5 states have the highest late delivery rate?* and *What is the refund window for damaged items?*

**Privacy and limits.** Your questions and answers are saved only in your own browser, and "Clear History" or logging out
removes them. The server keeps just who asked and whether it worked, never the question or the SQL. The Ask page runs on my
free model quota, so each person gets 10 questions an hour and the whole demo is capped per day.

![Dashboard in light mode](docs/dashboard-light.jpg)

| Dark mode | Ask a question |
|---|---|
| ![Dashboard in dark mode](docs/dashboard-dark.jpg) | ![An answer with the SQL, a chart and a table](docs/ask.jpg) |

## Why it is built this way

A model that writes SQL can be wrong and still sound sure. So the design assumes it will be wrong sometimes:

- **The numbers come from the database, not the model.** The model only writes a query. You always see the SQL
  next to the answer, so you can check it.
- **The query is boxed in.** One `SELECT` only, on a read-only database with file access turned off.
- **It is measured.** 56 questions with hand-written answers score the copilot on every change
  (see [Accuracy](#accuracy)), including where it fails.
- **Business terms are defined once.** `metrics.toml` says what "late deliveries" and "revenue" mean. The model's
  prompt is built from it, and the dashboard queries follow the same meanings, so a number on the dashboard and the
  same question in Ask should agree.

## What is in it

- **Data pipeline.** Loads the raw Olist CSV files into DuckDB, cleans them and runs data quality checks.
- **Question to SQL.** The model returns SQL and a short explanation as JSON. A bad query is retried once with the
  error message. Replies that cannot be parsed are retried too.
- **Document search (RAG).** Policy questions go to BM25 search over four short documents, and the model answers from
  the top three sections with citations. The documents are fictional, written for this demo.
- **Login and roles.** *Viewer* sees the dashboard, *analyst* can also ask questions, *admin* can also manage users
  and see recent activity. A one-click demo visit gets analyst rights only, for two hours. Passwords are hashed with scrypt, tokens are signed and expire after 8 hours, and
  repeated failed logins lock a username for a minute.
- **React dashboard.** KPI cards, a revenue line, category and state bars, and review scores. Every chart has a
  table view for keyboard and screen-reader users. Ask straight from the dashboard, light and dark mode, and a layout
  that works on phones.
- **Deploy.** A Docker image, a Render blueprint, and GitHub Actions that run the tests and build the image.

```
 question ──► agent.py ──► model writes SQL ──► db.py (SELECT only, read-only) ──► DuckDB
                 │                                                                  │
                 └─ policy question ─► rag.py (BM25 + citations)        rows ◄──────┘
                                                                          │
 browser (React) ◄── api.py (FastAPI, auth.py roles) ◄── rows, SQL, chart data
```

| File | Job |
|---|---|
| `pipeline.py`, `clean.sql` | Load CSVs, clean, check data quality |
| `metrics.toml` | One definition per business term |
| `agent.py` | Prompt, model call, parse, retry |
| `db.py` | Allows one `SELECT`, read-only |
| `rag.py`, `knowledge/` | Split documents by heading, rank with BM25, cite |
| `evaluate.py`, `evaluate_docs.py` | Score SQL accuracy and document search |
| `auth.py` | Users, scrypt hashes, signed tokens, roles |
| `dashboard.py` | Fixed queries behind the KPI cards and charts |
| `api.py` | FastAPI routes |
| `web/` | React and Vite front end, plain SVG charts |

## Accuracy

Execution accuracy: a question passes when the model's SQL returns the same rows as the hand-written SQL.
Real Olist data, `gemini-3.5-flash-lite` on Google's free tier.

| Run | Correct | What changed |
|---|---|---|
| 1 | 44 / 56 (79%) | Baseline |
| 2 | 50 / 56 (89%) | Parser accepts escaped quotes, one retry on unreadable replies, three prompt rules |

Read this number with care. I tuned the prompt after seeing run 1's failures on the same 56 questions, so 89% is
optimistic. I wrote both the questions and the answers, and the model is not fully deterministic. A fair score needs
questions that were never used while tuning. The misses, the two gold queries I changed and the method are in
[`eval/RESULTS.md`](eval/RESULTS.md).

Document search alone is scored on 14 questions: **9 of 14 correct at rank 1, 12 of 14 in the top 3**. The misses are
wording mismatches such as "postage" and "shipping". The next step is embeddings combined with BM25.

## Run it

The quickest way is one command. It installs, builds, creates a database from made-up data, asks you for an admin
login and starts the server:

```powershell
.\run.ps1
```

Use `.\run.ps1 -Real` once the real data is in `data\raw` (see [Data](#data)). The same steps by hand:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
pytest
cd web; npm install; npm run build; cd ..

python -m copilot.pipeline                 # real data in data/raw
# or: python scripts/make_sample_data.py; python -m copilot.pipeline --raw data/sample

python -m copilot.auth add admin admin     # asks for the password
uvicorn copilot.api:app
```

Open http://127.0.0.1:8000. The dashboard works without a model. Ask needs one: copy `.env.example` to `.env` and
fill in `LLM_BASE_URL`, `LLM_MODEL` and `LLM_API_KEY`. Any OpenAI-compatible endpoint works, and Google AI Studio has
a free tier. Set `COPILOT_SECRET` to a long random string, or everyone is logged out whenever the server restarts.

Measure accuracy with `python -m copilot.evaluate`. For front-end work, `npm run dev` in `web/` proxies to the API.

## Data

[Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce): 99,441
orders from 2016 to 2018, in Brazilian reais (shown as R$). Download it from Kaggle and unzip the CSV files into
`data/raw/`. It is not stored in git. A cleaned 19 MB copy (`deploy/olist.duckdb`) ships with the Docker image; see
`deploy/NOTICE.md`.

## Docker and deploy

```powershell
docker build -t supply-chain-copilot .
docker run -p 8000:8000 -v ${PWD}/data:/app/data -e COPILOT_SECRET=<random> -e COPILOT_ADMIN_USER=admin `
  -e COPILOT_ADMIN_PASSWORD=<8+ characters> -e LLM_BASE_URL=... -e LLM_MODEL=... -e LLM_API_KEY=... supply-chain-copilot
```

`COPILOT_ADMIN_USER` and `COPILOT_ADMIN_PASSWORD` create the first admin only when there are no users yet. CI builds
the image on every push; I have not built it locally.

**Render (free):** push to GitHub, choose New, then Blueprint, and pick the repository (`render.yaml` describes the
service). Enter `COPILOT_ADMIN_PASSWORD` and `LLM_API_KEY` when asked. Other hosts that run a container work with the
same variables; the port comes from `PORT`.

The demo button and logins come from `deploy/demo_users.json`, which the image copies in and the app reads at startup
(`COPILOT_DEMO_USERS`). Only viewer and analyst are accepted from that file, never admin. If you run this image yourself,
change the file or run with `-e COPILOT_DEMO_USERS=` to turn it off.

On the free plan the service sleeps after 15 minutes idle, its disk is wiped on restart, and it does not redeploy on
push when the repository was added by URL. Each restart recreates the admin from the environment and loses other
users and the activity log.

## Limits

- Logins and questions are rate limited in memory, so the limits reset on restart and apply per process. Set
  `COPILOT_ASK_PER_HOUR` (default 10) and `COPILOT_ASK_PER_DAY` (default 200, whole site) to change the question limits.
- The SQL runs read-only, but a wrong answer can still look convincing. Check the SQL shown with each answer.
- The model sees the schema and your question, not the data. Each question is sent to the model provider you configure.
- Accuracy is one run per row on a single author's question set; see [Accuracy](#accuracy).

## Credits

Data: [Olist Brazilian E-Commerce Public Dataset](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)
by Olist and André Sionek, CC BY-NC-SA 4.0. This project is for learning and portfolio use, not commercial use.
