"""Score document search alone (no language model): is the right section in the top results?"""

import json
from pathlib import Path

from copilot.rag import Index, default_index

QUESTIONS = Path(__file__).parents[2] / "eval" / "doc_questions.jsonl"


def load_questions(path: Path = QUESTIONS) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def evaluate(index: Index | None = None, k: int = 3) -> list[dict]:
    index = index or default_index()
    results = []
    for item in load_questions():
        found = [chunk.source for _, chunk in index.search(item["question"], k)]
        ranks = [found.index(s) + 1 for s in item["expected"] if s in found]
        results.append({**item, "found": found, "rank": min(ranks) if ranks else None})
    return results


def main() -> None:
    results = evaluate()
    for r in results:
        print(f"rank {r['rank'] or '-'}  {r['question']}")
    hit1 = sum(r["rank"] == 1 for r in results)
    hit3 = sum(r["rank"] is not None for r in results)
    print(f"\nhit@1: {hit1}/{len(results)}   hit@3: {hit3}/{len(results)}")


if __name__ == "__main__":
    main()
