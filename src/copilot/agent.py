"""Turn a question into SQL, run it, and retry once if the SQL fails."""

import json
import os
import tomllib
import urllib.request
from collections.abc import Callable
from pathlib import Path

import duckdb

from copilot.db import UnsafeQuery, run_select, schema_text

LLM = Callable[[list[dict]], str]
METRICS_FILE = Path(__file__).parent / "metrics.toml"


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
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)["choices"][0]["message"]["content"]
    except (OSError, KeyError, IndexError, ValueError) as error:
        raise LLMError(f"LLM request failed: {error}") from error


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
Return only JSON: {{"sql": "<one SELECT>", "explanation": "<one sentence on what it computes>"}}
If the tables cannot answer the question, return {{"sql": null, "explanation": "<why>"}}"""


def parse_reply(reply: str) -> tuple[str | None, str]:
    start, end = reply.find("{"), reply.rfind("}")
    try:
        data = json.loads(reply[start : end + 1])
        return data["sql"], str(data.get("explanation", ""))
    except (ValueError, KeyError, TypeError) as error:
        raise LLMError("The model did not return the expected JSON") from error


def ask(question: str, db_path: Path, llm: LLM = chat_llm) -> dict:
    messages = [
        {"role": "system", "content": system_prompt(db_path)},
        {"role": "user", "content": question},
    ]
    for attempt in (1, 2):
        reply = llm(messages)
        sql, explanation = parse_reply(reply)
        result = {"sql": sql, "explanation": explanation, "attempts": attempt,
                  "columns": [], "rows": [], "truncated": False, "error": None}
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
