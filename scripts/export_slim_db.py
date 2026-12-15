"""Copy only the cleaned tables into a small database that can be deployed with the app.

    python scripts/export_slim_db.py            # data/olist.duckdb -> deploy/olist.duckdb
"""

import sys
from pathlib import Path

import duckdb

from copilot.db import TABLES


def export(source: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.unlink(missing_ok=True)
    with duckdb.connect(str(target)) as con:
        con.execute(f"attach '{source}' as src (read_only)")
        for table in TABLES:
            con.execute(f"create table {table} as select * from src.{table}")
        con.execute("detach src")


if __name__ == "__main__":
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/olist.duckdb")
    target = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("deploy/olist.duckdb")
    export(source, target)
    print(f"{target}: {target.stat().st_size / 1e6:.1f} MB")
