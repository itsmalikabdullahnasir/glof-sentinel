"""Calibrate radar on 2025 scenes of a lake, then test it on 2026.

Usage: python pipeline/scripts/check_radar.py karambar [attabad ...]

Only clear optical outlines (high or medium confidence) are used, and radar is compared only
when one was taken within three days. Radar scenes near a frozen optical scene are skipped.
"""

import statistics
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path

from fetch_terrain import terrain_for

from glof_sentinel.lakes import load_lakes
from glof_sentinel.radar import (
    PAIR_DAYS,
    OpticalOutline,
    calibrate,
    nearest,
    radar_area_m2,
    still_there,
)
from glof_sentinel.sentinel1 import RadarCrop
from glof_sentinel.sentinel2 import Crop
from glof_sentinel.water import measure

ROOT = Path(__file__).resolve().parents[2]
SPLIT = "2026-01-01"


def optical(path, lake, terrain):
    crop = Crop.load(path)
    return crop.acquired_at, measure(crop, lake, terrain)


def check(slug, lake, pool):
    paths = list((ROOT / "data/raw/crops" / slug).glob("S2?_MSIL2A_202[56]*.npz"))
    results = list(
        pool.map(partial(optical, lake=lake, terrain=terrain_for(slug)), paths, chunksize=8)
    )
    outlines = [
        OpticalOutline(when, m.mask) for when, m in results if m.confidence in ("high", "medium")
    ]
    frozen = [when for when, m in results if m.status == "frozen"]
    crops = list(pool.map(RadarCrop.load, (ROOT / "data/raw/radar" / slug).glob("*.npz")))
    crops = [
        c for c in crops if not any(abs((c.acquired_at - f).days) <= 2 * PAIR_DAYS for f in frozen)
    ]
    train = [c for c in crops if c.acquired_at.isoformat() < SPLIT]
    test = [c for c in crops if c.acquired_at.isoformat() >= SPLIT]
    for orbit, d in sorted(calibrate(train, outlines, lake).items()):
        errors, confirmed, pairs = [], 0, 0
        for crop in (c for c in test if c.orbit == orbit):
            pair = nearest(outlines, crop.acquired_at)
            if pair is None or not pair.mask.any():
                continue
            pairs += 1
            confirmed += still_there(crop, pair.mask, d) is True
            area = radar_area_m2(crop, lake, d)
            if area is not None:
                errors.append(100 * (area / (pair.mask.sum() * 100) - 1))
        spread = (
            f"{statistics.median(errors):+.0f}% ({min(errors):+.0f} to {max(errors):+.0f})"
            if errors
            else "-"
        )
        print(
            f"| {slug} | {orbit} | {d.pairs} | {d.threshold_db:.0f} | {d.overlap:.2f} "
            f"| {'yes' if d.usable else 'no'} | {pairs} | {confirmed} | {spread} |",
            flush=True,
        )


def main(slugs):
    lakes = load_lakes(ROOT / "data/lakes.geojson")
    print(
        "| Lake | Orbit | 2025 pairs | Threshold dB | Overlap | Usable | 2026 pairs "
        "| Lake confirmed | Area error, median (range) |"
    )
    print("|---|---|---|---|---|---|---|---|---|")
    with ProcessPoolExecutor(6) as pool:
        for slug in slugs:
            check(slug, lakes[slug], pool)


if __name__ == "__main__":
    main(sys.argv[1:])
