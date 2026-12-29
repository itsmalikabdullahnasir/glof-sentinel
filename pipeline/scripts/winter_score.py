"""Load winter readings of sample lakes and dry sites, and score them against the pass marks.

Rules and pass marks are in docs/shadow-protocol.md.
"""

import json
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from functools import cache, partial
from pathlib import Path
from types import ModuleType

from fetch_terrain import terrain_for
from sample_score import lakes_in_split
from shapely import union_all

from glof_sentinel.lakes import Lake, load_lakes
from glof_sentinel.sentinel2 import Crop
from glof_sentinel.water import measure

ROOT = Path(__file__).resolve().parents[2]
SITES = ROOT / "data/validation/dry_sites.geojson"
TRUSTED = {"high", "medium"}
OLD_METHOD = "bbab254"  # the commit that locked s2-1.0


@dataclass
class Reading:
    place: str
    kind: str  # lake, shady or any (the last two are dry sites)
    scene: str
    true_m2: float  # inventory area; for a dry site, of the lake whose outline was moved
    old: tuple  # (status, area_m2, confidence) from method s2-1.0
    new: tuple


def cut(crop: Crop, lake: Lake) -> Crop:
    """The part of a wide crop that a normal download of this lake would hold."""
    west, south, east, north = lake.grid_bounds()
    left, top = (round(v) for v in ~crop.affine * (west, north))
    right, bottom = (round(v) for v in ~crop.affine * (east, south))
    if min(left, top) < 0 or bottom > crop.scl.shape[0] or right > crop.scl.shape[1]:
        raise ValueError(f"{lake.slug} does not fit inside {crop.scene_id}")
    window = (slice(top, bottom), slice(left, right))
    affine = crop.affine * crop.affine.translation(left, top)
    refl, scl = crop.refl[(slice(None), *window)], crop.scl[window]
    return Crop(crop.scene_id, crop.acquired_at, refl, scl, affine)


def places(split: str) -> dict[str, list[tuple[Lake, str, float]]]:
    """Every lake of a split with its dry sites: (search area, kind, inventory area)."""
    sites = load_lakes(SITES)
    rows = [f["properties"] for f in json.loads(SITES.read_text("utf-8"))["features"]]
    found = {}
    for slug, (lake, outlines) in lakes_in_split(split).items():
        area = union_all(outlines).area
        mine = [(sites[r["slug"]], r["kind"], area) for r in rows if r["lake"] == slug]
        found[slug] = [(lake, "lake", area), *mine]
    return found


@cache
def old_method():
    """The water module as it was at s2-1.0, read from git so the comparison cannot drift."""
    path = "pipeline/src/glof_sentinel/water.py"
    command = ["git", "show", f"{OLD_METHOD}:{path}"]
    source = subprocess.run(command, cwd=ROOT, capture_output=True, check=True).stdout
    module = ModuleType("glof_sentinel.water_s2_1_0")
    module.__package__ = "glof_sentinel"
    module.__file__ = str(ROOT / path)  # it loads water_model.json, unchanged, from here
    sys.modules[module.__name__] = module
    exec(compile(source, path, "exec"), module.__dict__)
    return module


def read_lake(split, job) -> list[Reading]:
    slug, spots = job
    terrain = terrain_for(slug)
    readings = []
    for path in sorted((ROOT / "data/raw/winter" / split / slug).glob("*.npz")):
        wide = Crop.load(path)
        for lake, kind, area in spots:
            crop = cut(wide, lake)
            results = [
                (m.status, m.area_m2, m.confidence)
                for m in (old_method().measure(crop, lake), measure(crop, lake, terrain))
            ]
            readings.append(Reading(lake.slug, kind, path.stem, area, *results))
    return readings


def read_split(split: str) -> list[Reading]:
    """Measure every place on every image with both methods."""
    with ProcessPoolExecutor(8) as pool:
        done = pool.map(partial(read_lake, split), places(split).items())
        return [r for rows in done for r in rows]


def false_lakes(readings: list[Reading], method: str) -> list[Reading]:
    """Trusted readings that report a lake on dry ground."""
    dry = [(r, getattr(r, method)) for r in readings if r.kind != "lake"]
    return [r for r, (_, a, c) in dry if c in TRUSTED and a > r.true_m2 / 5]


def table(readings: list[Reading]) -> tuple[list[tuple], int]:
    """Rows of (check, old result, new result, pass mark, passed), and the old false lakes."""
    dry = [r for r in readings if r.kind != "lake"]
    wet = [r for r in readings if r.kind == "lake"]
    old_false, new_false = (len(false_lakes(readings, m)) for m in ("old", "new"))

    def losses(method):
        areas = [(getattr(r, method), r.true_m2) for r in wet]
        trusted = [a / true for (_, a, c), true in areas if c in TRUSTED]
        return sum(x < 0.6 for x in trusted), len(trusted)

    def good(r, method):
        _, area, confidence = getattr(r, method)
        return confidence in TRUSTED and abs(area / r.true_m2 - 1) <= 0.25

    before = [r for r in wet if good(r, "old")]
    kept = sum(good(r, "new") for r in before)
    lost, trusted = losses("new")
    old_lost, old_trusted = losses("old")
    rows = [
        ("No false lakes", f"{old_false} of {len(dry)}",
         f"{new_false} of {len(dry)} ({100 * new_false / len(dry):.1f}%)",
         "at most 1%", new_false <= 0.01 * len(dry)),
        ("No false loss", f"{old_lost} of {old_trusted}", f"{lost} of {trusted}",
         "at most 5%", lost <= 0.05 * trusted),
        ("Good readings kept", str(len(before)), f"{kept} of {len(before)}",
         "at least 70%", kept >= 0.7 * len(before)),
    ]  # fmt: skip
    return rows, old_false
