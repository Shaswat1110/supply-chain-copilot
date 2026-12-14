"""Run SQL written by a model without letting it change data or read files."""

import threading
from pathlib import Path

import duckdb

MAX_ROWS = 200
TIMEOUT_SECONDS = 20
TABLES = ("orders", "order_items", "customers", "sellers", "products", "reviews", "payments")


class UnsafeQuery(ValueError):
    pass


def connect(db_path: Path) -> duckdb.DuckDBPyConnection:
    return duckdb.connect(
        str(db_path), read_only=True, config={"enable_external_access": False}
    )


def run_select(db_path: Path, sql: str) -> tuple[list[str], list[tuple], bool]:
    """Return column names, up to MAX_ROWS rows, and whether rows were cut off."""
    with connect(db_path) as con:
        statements = con.extract_statements(sql)
        if len(statements) != 1 or statements[0].type != duckdb.StatementType.SELECT:
            raise UnsafeQuery("Only a single SELECT statement is allowed")
        timer = threading.Timer(TIMEOUT_SECONDS, con.interrupt)
        timer.start()
        try:
            cursor = con.execute(statements[0])
            columns = [column[0] for column in cursor.description]
            rows = cursor.fetchmany(MAX_ROWS + 1)
        finally:
            timer.cancel()
    return columns, rows[:MAX_ROWS], len(rows) > MAX_ROWS


def schema_text(db_path: Path) -> str:
    with connect(db_path) as con:
        lines = []
        for table in TABLES:
            columns = con.execute(f"describe {table}").fetchall()
            lines.append(f"{table}({', '.join(f'{c[0]} {c[1]}' for c in columns)})")
    return "\n".join(lines)
