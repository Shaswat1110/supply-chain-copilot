"""Turn a question into SQL, run it, and retry once if the SQL fails."""

import json
import os
import time
import tomllib
import urllib.error
import urllib.request
from collections.abc import Callable
from pathlib import Path

import duckdb

from copilot.db import UnsafeQuery, run_select, schema_text
from copilot.rag import default_index

LLM = Callable[[list[dict]], str]
METRICS_FILE = Path(__file__).parent / "metrics.toml"


RETRIES = 5


class LLMError(RuntimeError):
    pass


def chat_llm(messages: list[dict]) -> str:
    """Call any OpenAI-compatible chat endpoint, set by environment variables."""
    base_url = os.environ.get("LLM_BASE_URL")
    model = os.environ.get("LLM_MODEL")
    if not base_url or not model:
        raise LLMError("Set LLM_BASE_URL and LLM_MODEL (and LLM_API_KEY if needed)")
    headers = {"Content-Type": "application/json", "User-Agent": "supply-chain-copilot"}
    if key := os.environ.get("LLM_API_KEY"):
        headers["Authorization"] = f"Bearer {key}"
    body = json.dumps({"model": model, "messages": messages, "temperature": 0}).encode()
    request = urllib.request.Request(f"{base_url.rstrip('/')}/chat/completions", body, headers)
    for attempt in range(1, RETRIES + 1):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)["choices"][0]["message"]["content"]
        except urllib.error.HTTPError as error:
            # Free tiers rate limit often: wait and try again instead of failing the question.
            if error.code in (429, 503) and attempt < RETRIES:
                wait = error.headers.get("Retry-After", "")
                time.sleep(min(float(wait) if wait.replace(".", "", 1).isdigit() else 15 * attempt, 90))
                continue
            raise LLMError(f"LLM request failed: HTTP {error.code} {error.read()[:200]!r}") from error
        except (OSError, KeyError, IndexError, ValueError) as error:
            raise LLMError(f"LLM request failed: {error}") from error
    raise LLMError("LLM request failed: still rate limited after several tries")


def system_prompt(db_path: Path) -> str:
    metrics = tomllib.loads(METRICS_FILE.read_text(encoding="utf-8"))
    metric_lines = "\n".join(
        f"- {name}: {m['meaning']}. SQL: {m['sql']}. From: {m['tables']}"
        for name, m in metrics.items()
    )
    return f"""You write DuckDB SQL for supply chain questions.

Tables:
{schema_text(db_path)}

Metric definitions (use these exactly):
{metric_lines}

The data is historical. Treat max(orders.purchased_at) as today for words like "last month".
Do not filter by order status unless the question asks for it or a metric definition requires it
(only revenue excludes canceled and unavailable orders).
Never join order_items directly to payments: an order has several items and several payments, so sums
double count. Total each table separately first.
For "which" and "top N" questions, return the name and the measure it was ranked by, and break ties by name.
Return only JSON: {{"sql": "<one SELECT>", "explanation": "<one sentence on what it computes>"}}
If the question is about a policy, rule, definition or process rather than numbers in the tables,
return {{"docs": "<short search query for the policy documents>"}}
If neither the tables nor the policy documents can answer, return {{"sql": null, "explanation": "<why>"}}"""


DOCS_PROMPT = """Answer the question using only the excerpts below.
If they do not answer it, say that they do not. Cite each fact with its source in square brackets,
for example [returns-policy.md > Refund timing]. Be brief."""


def parse_reply(reply: str) -> dict:
    start, end = reply.find("{"), reply.rfind("}")
    text = reply[start : end + 1]
    try:
        data = json.loads(text)
    except ValueError:
        try:
            # Some models escape every quote inside the JSON: {\"sql\": ...}
            data = json.loads(text.replace('\\"', '"'))
        except ValueError as error:
            raise LLMError("The model did not return the expected JSON") from error
    if not isinstance(data, dict) or not ("sql" in data or data.get("docs")):
        raise LLMError("The model did not return the expected JSON")
    return data


def empty_result(attempt: int = 1) -> dict:
    return {"sql": None, "explanation": "", "attempts": attempt, "columns": [], "rows": [],
            "truncated": False, "error": None, "answer": None, "sources": []}


def answer_from_docs(question: str, search_query: str, llm: LLM) -> dict:
    result = empty_result()
    hits = default_index().search(search_query, k=3) or default_index().search(question, k=3)
    if not hits:
        result["answer"] = "I could not find anything about that in the policy documents."
        return result
    excerpts = "\n\n".join(f"[{chunk.source}]\n{chunk.text}" for _, chunk in hits)
    result["answer"] = llm([
        {"role": "system", "content": DOCS_PROMPT},
        {"role": "user", "content": f"Excerpts:\n{excerpts}\n\nQuestion: {question}"},
    ]).strip()
    result["sources"] = [chunk.source for _, chunk in hits]
    return result


def ask(question: str, db_path: Path, llm: LLM = chat_llm) -> dict:
    messages = [
        {"role": "system", "content": system_prompt(db_path)},
        {"role": "user", "content": question},
    ]
    for attempt in (1, 2):
        reply = llm(messages)
        try:
            data = parse_reply(reply)
        except LLMError:
            if attempt == 2:
                raise
            messages += [
                {"role": "assistant", "content": reply},
                {"role": "user", "content": 'That was not valid JSON. Return only {"sql": ..., "explanation": ...}.'},
            ]
            continue
        if data.get("docs"):
            return answer_from_docs(question, str(data["docs"]), llm)
        sql = data["sql"]
        result = empty_result(attempt)
        result["sql"], result["explanation"] = sql, str(data.get("explanation", ""))
        if not sql:
            return result
        try:
            result["columns"], result["rows"], result["truncated"] = run_select(db_path, sql)
            return result
        except (duckdb.Error, UnsafeQuery) as error:
            result["error"] = str(error)
            messages += [
                {"role": "assistant", "content": reply},
                {"role": "user", "content": f"That SQL failed: {error}\nReturn corrected JSON."},
            ]
    return result
