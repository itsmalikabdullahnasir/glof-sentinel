"""Load sampled lakes and score measured areas against the pass marks in the protocol."""

import json
import statistics
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from rasterio.features import geometry_mask
from shapely import union_all

from glof_sentinel.inventory import load_inventory
from glof_sentinel.lakes import Lake, load_lakes
from glof_sentinel.sentinel2 import Crop

ROOT = Path(__file__).resolve().parents[2]
SAMPLE = ROOT / "data/validation/sample_lakes.geojson"


@dataclass
class LakeData:
    lake: Lake
    crops: list[Crop]
    truth: np.ndarray
    area_m2: float


def lakes_in_split(split: str) -> dict[str, tuple[Lake, list]]:
    """Lakes of one split, with every inventory outline inside each search area."""
    rows = [f["properties"] for f in json.loads(SAMPLE.read_text("utf-8"))["features"]]
    lakes = load_lakes(SAMPLE)
    inventory = load_inventory(ROOT / "data/raw/HKH-PK.zip")[1].values()
    found = {}
    for slug in (r["slug"] for r in rows if r["split"] == split):
        extent = lakes[slug].extent
        found[slug] = (
            lakes[slug],
            [g.intersection(extent) for g in inventory if g.intersects(extent)],
        )
    return found


def sample_lake_data(split: str, slug: str, row) -> LakeData:
    lake, outlines = row
    folder = ROOT / "data/raw/sample" / split / slug
    crops = [Crop.load(p) for p in sorted(folder.glob("*.npz"))]
    truth = ~geometry_mask(outlines, crops[0].scl.shape, crops[0].affine)
    # The inventory lists some lakes twice, so overlapping outlines are merged, not added.
    return LakeData(lake, crops, truth, union_all(outlines).area)


def score(results: dict[str, list], areas: dict[str, float]) -> tuple[str, bool]:
    """Results hold (area_m2, confidence) per scene. Returns a table and whether all pass."""
    trusted = {s: [a for a, c in rows if c in ("high", "medium")] for s, rows in results.items()}
    errors = {s: statistics.median(a) / areas[s] - 1 for s, a in trusted.items() if a}
    scenes = sum(map(len, trusted.values()))
    losses = sum(a < 0.6 * areas[s] for s, rows in trusted.items() for a in rows)
    typical = 100 * statistics.median(abs(e) for e in errors.values())
    close = 100 * sum(abs(e) <= 0.25 for e in errors.values()) / len(errors)
    lost = 100 * losses / scenes
    checks = [
        ("Typical error", f"{typical:.1f}%", "15% or less", typical <= 15),
        ("Consistency", f"{close:.0f}% of lakes within 25%", "at least 70%", close >= 70),
        ("No false loss", f"{losses} of {scenes} scenes ({lost:.1f}%)", "at most 5%", lost <= 5),
        ("Coverage", f"{len(errors)} of {len(results)} lakes", "at least 24", len(errors) >= 24),
    ]
    lines = ["| Check | Result | Pass mark | Verdict |", "|---|---|---|---|"]
    lines += [f"| {n} | {r} | {m} | {'pass' if ok else 'FAIL'} |" for n, r, m, ok in checks]
    return "\n".join(lines), all(ok for *_, ok in checks)
