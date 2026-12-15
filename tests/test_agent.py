import json

import pytest
from fastapi.testclient import TestClient
from make_sample_data import make

from copilot.agent import ask
from copilot.api import create_app
from copilot.db import UnsafeQuery, run_select
from copilot.evaluate import evaluate, load_questions, same_result
from copilot.pipeline import build


@pytest.fixture(scope="module")
def db(tmp_path_factory):
    folder = tmp_path_factory.mktemp("sample")
    make(folder)
    results = build(folder, folder / "sample.duckdb")
    assert all(bad == 0 for _, _, bad in results)
    return folder / "sample.duckdb"


def fake_llm(*sqls):
    """Reply with each SQL in turn, so tests need no real model."""
    replies = iter(json.dumps({"sql": s, "explanation": "test"}) for s in sqls)
    return lambda messages: next(replies)


@pytest.mark.parametrize("sql", [
    "delete from orders",
    "drop table orders",
    "select 1; delete from orders",
    "copy orders to 'out.csv'",
    "attach 'other.db'",
])
def test_writes_are_blocked(db, sql):
    with pytest.raises(UnsafeQuery):
        run_select(db, sql)


def test_reading_files_is_blocked(db):
    with pytest.raises(Exception, match="(?i)permission|disabled"):
        run_select(db, "select * from read_text('README.md')")


def test_retries_once_after_bad_sql(db):
    answer = ask("how many orders", db, fake_llm("select nope from orders",
                                                 "select count(*) from orders"))
    assert answer["rows"] == [(500,)]
    assert answer["attempts"] == 2
    assert answer["error"] is None


def test_every_gold_query_runs_and_returns_rows(db):
    for item in load_questions():
        assert run_select(db, item["sql"])[1], item["question"]


def test_scorer(db):
    assert same_result([(1, "a"), (2, "b")], [("b", 2), ("a", 1)], ordered=False)
    assert not same_result([(1,), (2,)], [(2,), (1,)], ordered=True)
    questions = load_questions()[:2]
    right_then_wrong = fake_llm(questions[0]["sql"], "select -1")
    assert [r["passed"] for r in evaluate(db, right_then_wrong, questions)] == [True, False]


def test_parse_reply_handles_fences_and_escaped_quotes():
    from copilot.agent import parse_reply
    assert parse_reply('```json\n{"sql": "select 1", "explanation": "x"}\n```')["sql"] == "select 1"
    assert parse_reply('```json\n{\\"sql\\": \\"select 1\\", \\"explanation\\": \\"x\\"}\n```')["sql"] == "select 1"


def test_unreadable_reply_is_retried_once(db):
    replies = iter(["not json", json.dumps({"sql": "select count(*) from orders", "explanation": "x"})])
    answer = ask("how many orders", db, lambda messages: next(replies))
    assert answer["rows"] == [(500,)] and answer["attempts"] == 2


def test_month_label_equals_first_of_month():
    from datetime import datetime
    assert same_result([(datetime(2017, 11, 1), 5)], [("2017-11", 5)], ordered=False)
