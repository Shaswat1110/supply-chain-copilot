import json

from test_agent import db, fake_llm  # noqa: F401  (db is a pytest fixture)

from copilot.agent import ask
from copilot.evaluate_docs import evaluate
from copilot.rag import Index, load_chunks, tokenize


def test_documents_are_split_by_heading():
    sources = [chunk.source for chunk in load_chunks()]
    assert "returns-policy.md > Refund timing" in sources
    assert len(sources) == len(set(sources))


def test_plural_words_match():
    assert tokenize("Refunds are issued") == tokenize("refund issued")


def test_exact_topic_ranks_first():
    index = Index(load_chunks())
    top = index.search("how long until the refund is issued", k=1)[0][1]
    assert top.source == "returns-policy.md > Refund timing"


def test_unrelated_query_finds_nothing():
    assert Index(load_chunks()).search("zebra xylophone") == []


def test_retrieval_does_not_get_worse():
    # Baseline measured when this was written: 9/14 at rank 1 and 12/14 in the top 3.
    results = evaluate()
    assert sum(r["rank"] == 1 for r in results) >= 9
    assert sum(r["rank"] is not None for r in results) >= 12


def test_policy_question_is_answered_from_documents(db):  # noqa: F811
    seen = []

    def llm(messages):
        seen.append(messages)
        if len(seen) == 1:
            return json.dumps({"docs": "refund timing"})
        return "Within 5 business days [returns-policy.md > Refund timing]."

    answer = ask("How fast are refunds?", db, llm)
    assert answer["sql"] is None
    assert "5 business days" in answer["answer"]
    assert "returns-policy.md > Refund timing" in answer["sources"]
    # The model saw the retrieved text, not just the question.
    assert "5 business days" in seen[1][1]["content"]


def test_nothing_found_skips_the_model(db):  # noqa: F811
    calls = []

    def llm(messages):
        calls.append(1)
        return json.dumps({"docs": "zebra xylophone"})

    answer = ask("zebra xylophone", db, llm)
    assert "could not find" in answer["answer"]
    assert len(calls) == 1
