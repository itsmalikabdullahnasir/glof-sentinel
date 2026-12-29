"""Measure all lakes over two years and compare late summer 2025 with late summer 2026.

Usage: python pipeline/scripts/measure_all.py [slug ...]
Writes docs/results/two_year/<slug>.csv for the lakes named, or all of them, then rebuilds
docs/results/two_year/summary.md from every series there.

The comparison rule was fixed before any result was seen. For each lake and year, take the median
of the trusted (high or medium confidence) areas from 1 August to 15 October. A change counts as
clear only if it is larger than the two typical uncertainties added together, and each year has at
least three trusted readings.
"""

import csv
import json
import statistics
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path

from fetch_terrain import terrain_for
from measure_lake import FIELDS, one

from glof_sentinel.lakes import load_lakes
from glof_sentinel.water import METHOD_VERSION

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs/results/two_year"
FIRST, LAST = "2024-12-30", "2026-12-29"
SEASON = ("08-01", "10-15")
MIN_READINGS = 3
# Found by eye after the first run. The rule still says "no clear change" here, but it is wrong.
INVALID = {"chatiboi": "not valid: 2025 includes glacier ice"}


def series(slug: str, lake, pool) -> list[tuple]:
    paths = sorted((ROOT / "data/raw/crops" / slug).glob("*.npz"))
    # The date is the third part of the scene name. Older Shisper scenes are skipped here.
    first, last = FIRST.replace("-", ""), LAST.replace("-", "")
    paths = [p for p in paths if first <= p.name.split("_")[2][:8] <= last]
    measured = pool.map(partial(one, lake=lake, terrain=terrain_for(slug)), paths, chunksize=8)
    return sorted(measured)


def trusted(rows: list[dict]) -> list[dict]:
    return [r for r in rows if r["status"] == "ok" and r["confidence"] in ("high", "medium")]


def season(rows: list[dict], year: str) -> tuple[int, float, float] | None:
    """Number of trusted late summer readings, their median area and median uncertainty."""
    used = [
        r for r in trusted(rows)
        if r["date"][:4] == year and SEASON[0] <= r["date"][5:] <= SEASON[1]
    ]  # fmt: skip
    if not used:
        return None
    areas, errors = ([float(r[k]) for r in used] for k in ("area_km2", "uncertainty_km2"))
    return len(used), statistics.median(areas), statistics.median(errors)


def compare(before, after) -> str:
    if not before or not after or min(before[0], after[0]) < MIN_READINGS:
        return "too few readings"
    change = after[1] - before[1]
    if abs(change) <= before[2] + after[2]:
        return "no clear change"
    size = f"{100 * change / before[1]:+.0f}%" if before[1] else f"{change:+.3f} km²"
    return ("grew " if change > 0 else "shrank ") + size


def cell(value) -> str:
    return f"{value[1]:.3f} ± {value[2]:.3f} (n={value[0]})" if value else "-"


def summary(properties: list[dict]) -> str:
    lines = [
        "# Two years of lake areas",
        "",
        f"Optical method `{METHOD_VERSION}`, {FIRST} to {LAST}. Made by "
        "`pipeline/scripts/measure_all.py`, which also holds the comparison rule.",
        "",
        "Late summer is 1 August to 15 October: median area in km² ± median uncertainty.",
        "",
        "| Lake | Region | Scenes | Measured | Trusted | Late summer 2025 | Late summer 2026 "
        "| Change |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for p in properties:
        path = OUT / f"{p['slug']}.csv"
        if not path.exists():
            continue
        rows = list(csv.DictReader(path.open(encoding="utf-8")))
        status = Counter(r["status"] for r in rows)
        before, after = season(rows, "2025"), season(rows, "2026")
        change = INVALID.get(p["slug"]) or compare(before, after)
        lines.append(
            f"| {p['name']} | {p['region']} | {len(rows)} | {status['ok']} | {len(trusted(rows))} "
            f"| {cell(before)} | {cell(after)} | {change} |"
        )
    return "\n".join(lines) + "\n"


def main(slugs: list[str]) -> None:
    lakes = load_lakes(ROOT / "data/lakes.geojson")
    OUT.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(6) as pool:
        for slug in slugs or lakes:
            rows = series(slug, lakes[slug], pool)
            with (OUT / f"{slug}.csv").open("w", newline="\n", encoding="utf-8") as file:
                writer = csv.writer(file, lineterminator="\n")
                writer.writerow(FIELDS)
                writer.writerows(rows)
            print(f"{slug}: {len(rows)} scenes", flush=True)
    features = json.loads((ROOT / "data/lakes.geojson").read_text(encoding="utf-8"))["features"]
    text = summary([f["properties"] for f in features])
    (OUT / "summary.md").write_text(text, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main(sys.argv[1:])
