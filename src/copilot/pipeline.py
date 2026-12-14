"""Load the Olist CSVs into DuckDB, build cleaned tables and check them."""

import argparse
import sys
from pathlib import Path

import duckdb

RAW_FILES = {
    "orders": "olist_orders_dataset.csv",
    "order_items": "olist_order_items_dataset.csv",
    "customers": "olist_customers_dataset.csv",
    "sellers": "olist_sellers_dataset.csv",
    "products": "olist_products_dataset.csv",
    "reviews": "olist_order_reviews_dataset.csv",
    "payments": "olist_order_payments_dataset.csv",
    "categories": "product_category_name_translation.csv",
}

SQL_DIR = Path(__file__).parent

# Each query counts the rows that break a rule. "error" stops the build, "warn" is reported.
CHECKS = [
    ("error", "duplicate order_id", "select count(*) - count(distinct order_id) from orders"),
    ("error", "duplicate order item",
     "select count(*) - count(distinct (order_id, order_item_id)) from order_items"),
    ("error", "item without an order",
     "select count(*) from order_items i anti join orders o using (order_id)"),
    ("error", "item without a seller",
     "select count(*) from order_items i anti join sellers s using (seller_id)"),
    ("error", "order without a customer",
     "select count(*) from orders o anti join customers c using (customer_id)"),
    ("error", "negative price or freight",
     "select count(*) from order_items where price < 0 or freight_value < 0"),
    ("warn", "delivered order with no delivery date",
     "select count(*) from orders where order_status = 'delivered' and delivered_at is null"),
    ("warn", "delivered before purchased",
     "select count(*) from orders where delivered_at < purchased_at"),
]


def load_raw(con: duckdb.DuckDBPyConnection, raw_dir: Path) -> None:
    missing = [name for name in RAW_FILES.values() if not (raw_dir / name).is_file()]
    if missing:
        raise FileNotFoundError(f"Missing in {raw_dir}: {', '.join(missing)}")
    con.execute("create schema if not exists raw")
    for table, filename in RAW_FILES.items():
        # Read everything as text; types are set explicitly in clean.sql.
        con.read_csv(str(raw_dir / filename), header=True, all_varchar=True).create_view("incoming")
        con.execute(f"create or replace table raw.{table} as select * from incoming")
        con.execute("drop view incoming")


def build_clean(con: duckdb.DuckDBPyConnection) -> None:
    con.execute((SQL_DIR / "clean.sql").read_text(encoding="utf-8"))


def run_checks(con: duckdb.DuckDBPyConnection) -> list[tuple[str, str, int]]:
    results = []
    for level, name, query in CHECKS:
        bad_rows = con.execute(query).fetchone()[0]
        results.append((level, name, bad_rows))
    return results


def build(raw_dir: Path, db_path: Path) -> list[tuple[str, str, int]]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with duckdb.connect(str(db_path)) as con:
        load_raw(con, raw_dir)
        build_clean(con)
        return run_checks(con)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, default=Path("data/raw"))
    parser.add_argument("--db", type=Path, default=Path("data/olist.duckdb"))
    args = parser.parse_args()

    try:
        results = build(args.raw, args.db)
    except FileNotFoundError as error:
        print(error)
        return 1

    for level, name, bad_rows in results:
        status = "ok" if bad_rows == 0 else level.upper()
        print(f"{status:5} {name}: {bad_rows}")
    return int(any(level == "error" and bad_rows for level, _, bad_rows in results))


if __name__ == "__main__":
    sys.exit(main())
