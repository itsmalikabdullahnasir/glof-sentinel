"""Measure every saved crop of one lake and write output/<slug>_series.csv.

Usage: python pipeline/scripts/measure_lake.py shisper [first date] [last date]
"""

import csv
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path

from fetch_terrain import terrain_for

from glof_sentinel.lakes import load_lakes
from glof_sentinel.sentinel2 import Crop
from glof_sentinel.water import METHOD_VERSION, measure

ROOT = Path(__file__).resolve().parents[2]
FIELDS = (
    "date status area_km2 uncertainty_km2 confidence visible_pct snow_pct ice_pct "
    "scene_id method_version"
).split()


def fmt(value, digits):
    return "" if value is None else f"{value:.{digits}f}"


def one(path, lake, terrain):
    return describe(Crop.load(path), lake, terrain)


def describe(crop, lake, terrain) -> tuple:
    """One row of the series, in the order of FIELDS."""
    m = measure(crop, lake, terrain)
    km2 = [None if v is None else v / 1e6 for v in (m.area_m2, m.uncertainty_m2)]
    return (
        crop.acquired_at.date().isoformat(), m.status, fmt(km2[0], 4), fmt(km2[1], 4),
        m.confidence or "", fmt(m.visible_pct, 0), fmt(m.snow_pct, 0), fmt(m.ice_pct, 0),
        crop.scene_id, METHOD_VERSION,
    )  # fmt: skip


def main(slug, first="0000", last="9999"):
    lake = load_lakes(ROOT / "data/lakes.geojson")[slug]
    paths = [p for p in (ROOT / "data/raw/crops" / slug).glob("*.npz") if ".part" not in p.name]
    with ProcessPoolExecutor(6) as pool:
        rows = sorted(
            pool.map(partial(one, lake=lake, terrain=terrain_for(slug)), paths, chunksize=8)
        )
    rows = [r for r in rows if first <= r[0] <= last]
    out = ROOT / "output" / f"{slug}_series.csv"
    out.parent.mkdir(exist_ok=True)
    with out.open("w", newline="\n", encoding="utf-8") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(FIELDS)
        writer.writerows(rows)
    print(f"{len(rows)} scenes written to {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
