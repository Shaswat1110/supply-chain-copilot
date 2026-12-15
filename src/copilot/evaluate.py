"""Score the agent: does its SQL return the same result as the hand-written SQL?"""

import argparse
import json
import re
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from copilot.agent import LLM, LLMError, ask, chat_llm
from copilot.db import run_select

QUESTIONS = Path(__file__).parents[2] / "eval" / "questions.jsonl"


MONTH_LABEL = re.compile(r"^\d{4}-\d{2}$")


def _value(value) -> str:
    if isinstance(value, str) and MONTH_LABEL.match(value):
        return f"{value}-01"  # '2017-11' and the date 2017-11-01 are the same month
    if isinstance(value, (float, Decimal)):
        return f"{float(value):.4f}"
    if isinstance(value, int) and not isinstance(value, bool):
        return f"{value:.4f}"
    if isinstance(value, datetime) and value.time() == datetime.min.time():
        return value.date().isoformat()  # midnight timestamps are just dates
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return str(value)


def same_result(expected: list, actual: list, ordered: bool) -> bool:
    """Compare rows, ignoring column names and column order."""
    a = [sorted(map(_value, row)) for row in expected]
    b = [sorted(map(_value, row)) for row in actual]
    return a == b if ordered else sorted(a) == sorted(b)


def load_questions(path: Path = QUESTIONS) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def evaluate(db_path: Path, llm: LLM = chat_llm, questions: list[dict] | None = None) -> list[dict]:
    results = []
    for item in questions or load_questions():
        _, expected, _ = run_select(db_path, item["sql"])
        try:
            answer = ask(item["question"], db_path, llm)
            passed = answer["error"] is None and same_result(
                expected, answer["rows"], item.get("ordered", False)
            )
            results.append({**item, "passed": passed, "predicted": answer["sql"]})
        except LLMError as error:
            results.append({**item, "passed": False, "predicted": None, "error": str(error)})
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=Path("data/olist.duckdb"))
    parser.add_argument("--out", type=Path, default=Path("data/eval_results.json"))
    args = parser.parse_args()

    results = evaluate(args.db)
    args.out.write_text(json.dumps(results, indent=2), encoding="utf-8")
    for result in results:
        print("pass" if result["passed"] else "FAIL", result["question"])
    passed = sum(r["passed"] for r in results)
    errors = sum(1 for r in results if r.get("error") and not r["passed"] and r["predicted"] is None)
    print(f"\n{passed}/{len(results)} correct. Details: {args.out}")
    if errors:
        print(f"{errors} of the misses were model request errors (rate limits, network), not wrong SQL: rerun.")


if __name__ == "__main__":
    main()
