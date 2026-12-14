"""Tests on tiny made-up CSVs, so they run without the real dataset."""

import duckdb
import pytest

from copilot.pipeline import RAW_FILES, build

ROWS = {
    "orders": [
        "order_id,customer_id,order_status,order_purchase_timestamp,"
        "order_delivered_customer_date,order_estimated_delivery_date",
        "o1,c1,delivered,2018-01-01 10:00:00,2018-01-10 18:00:00,2018-01-10 00:00:00",
        "o2,c1,delivered,2018-01-01 10:00:00,2018-01-12 09:00:00,2018-01-10 00:00:00",
        "o3,c1,shipped,2018-01-01 10:00:00,,2018-01-10 00:00:00",
    ],
    "order_items": [
        "order_id,order_item_id,product_id,seller_id,price,freight_value",
        "o1,1,p1,s1,10.50,2.00",
    ],
    "customers": [
        "customer_id,customer_unique_id,customer_city,customer_state",
        "c1,u1,patna,BR",
    ],
    "sellers": ["seller_id,seller_city,seller_state", "s1,sao paulo,SP"],
    "products": ["product_id,product_category_name", "p1,brinquedos"],
    "reviews": [
        "review_id,order_id,review_score,review_answer_timestamp",
        "r1,o1,1,2018-01-11 00:00:00",
        "r2,o1,5,2018-01-12 00:00:00",
    ],
    "payments": ["order_id,payment_type,payment_value", "o1,credit_card,12.50"],
    "categories": [
        "product_category_name,product_category_name_english",
        "brinquedos,toys",
    ],
}


def write_raw(folder, rows=ROWS):
    for table, lines in rows.items():
        (folder / RAW_FILES[table]).write_text("\n".join(lines) + "\n", encoding="utf-8")


def query(db, sql):
    with duckdb.connect(str(db)) as con:
        return con.execute(sql).fetchall()


def test_late_flag_compares_days(tmp_path):
    write_raw(tmp_path)
    build(tmp_path, tmp_path / "test.duckdb")
    flags = query(tmp_path / "test.duckdb", "select is_late from orders order by order_id")
    assert flags == [(False,), (True,), (None,)]


def test_latest_review_and_english_category(tmp_path):
    write_raw(tmp_path)
    build(tmp_path, tmp_path / "test.duckdb")
    assert query(tmp_path / "test.duckdb", "select score from reviews") == [(5,)]
    assert query(tmp_path / "test.duckdb", "select category from products") == [("toys",)]


def test_checks_catch_an_orphan_item(tmp_path):
    rows = dict(ROWS, order_items=ROWS["order_items"] + ["missing,1,p1,s1,1.00,1.00"])
    write_raw(tmp_path, rows)
    results = build(tmp_path, tmp_path / "test.duckdb")
    assert ("error", "item without an order", 1) in results


def test_missing_file_is_reported(tmp_path):
    with pytest.raises(FileNotFoundError, match="olist_orders_dataset.csv"):
        build(tmp_path, tmp_path / "test.duckdb")
