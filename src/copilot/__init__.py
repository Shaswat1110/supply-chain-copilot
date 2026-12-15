"""Supply chain analytics copilot."""

import os
from pathlib import Path


def load_env(path: Path = Path(".env")) -> None:
    """Read KEY=VALUE lines from a .env file. Variables already set in the shell win."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_env()
