"""Read a saved lake series, refusing one made by another method version."""

import csv
from pathlib import Path

from glof_sentinel.water import METHOD_VERSION

OUTPUT = Path(__file__).resolve().parents[2] / "output"


def read_series(slug: str) -> list[dict]:
    path = OUTPUT / f"{slug}_series.csv"
    with path.open(encoding="utf-8") as file:
        rows = list(csv.DictReader(file))
    versions = {r["method_version"] for r in rows}
    if versions != {METHOD_VERSION}:
        found = ", ".join(sorted(versions)) or "nothing"
        raise SystemExit(f"{path.name} holds {found}, not {METHOD_VERSION}: rerun measure_lake.py")
    return rows
