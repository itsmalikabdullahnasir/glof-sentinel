"""Test the locked method on Borith, a lake never used to design it.

Pass marks, set before the first run. High and medium confidence scenes only:
  1. Size:     median from 15 August to 15 October 2020 within 15% of the 2020 inventory area.
  2. Steady:   from July to October 2025-26, at least 90% within 15% of their own median.
  3. No false drainage: in 2025-26, none more than 40% below that median.
  4. Radar:    calibrated on 2025, at least one direction is usable, and usable directions
               confirm the lake in at least 80% of the 2026 comparisons.
"""

import statistics
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path

from check_radar import SPLIT, optical

from glof_sentinel.inventory import load_inventory
from glof_sentinel.lakes import load_lakes
from glof_sentinel.radar import PAIR_DAYS, OpticalOutline, calibrate, nearest, still_there
from glof_sentinel.sentinel1 import RadarCrop
from glof_sentinel.water import METHOD_VERSION

ROOT = Path(__file__).resolve().parents[2]
SLUG, INVENTORY_ID = "borith", 5559


def main():
    lake = load_lakes(ROOT / "data/lakes.geojson")[SLUG]
    truth = load_inventory(ROOT / "data/raw/HKH-PK.zip")[1][INVENTORY_ID].area
    with ProcessPoolExecutor(6) as pool:
        paths = list((ROOT / "data/raw/crops" / SLUG).glob("*.npz"))
        scenes = sorted(
            pool.map(partial(optical, lake=lake), paths, chunksize=8), key=lambda s: s[0]
        )
        radar = list(pool.map(RadarCrop.load, (ROOT / "data/raw/radar" / SLUG).glob("*.npz")))
    good = [(w.date().isoformat(), w, m) for w, m in scenes if m.confidence in ("high", "medium")]
    results = []

    size = [m.area_m2 for d, _, m in good if "2020-08-15" <= d <= "2020-10-15"]
    error = 100 * (statistics.median(size) / truth - 1) if size else None
    results.append(
        ("Size", f"{len(size)} scenes, {error:+.0f}% from {truth / 1e6:.3f} km²", abs(error) <= 15)
        if size
        else ("Size", "no usable scene", False)
    )

    recent = [(d, m.area_m2) for d, _, m in good if d >= "2025"]
    summer = [a for d, a in recent if "07" <= d[5:7] <= "10"]
    if summer:
        median = statistics.median(summer)
        steady = sum(abs(a - median) <= 0.15 * median for a in summer) / len(summer)
        text = (
            f"{len(summer)} scenes, median {median / 1e6:.3f} km², {100 * steady:.0f}% within 15%"
        )
        results.append(("Steady", text, steady >= 0.9))
        drops = [d for d, a in recent if a < 0.6 * median]
        text = f"{len(drops)} of {len(recent)} scenes more than 40% low {' '.join(drops)}"
        results.append(("No false drainage", text, not drops))
    else:
        results.append(("Steady", "no usable scene", False))

    outlines = [OpticalOutline(w, m.mask) for _, w, m in good]
    frozen = [w for w, m in scenes if m.status == "frozen"]
    radar = [
        r for r in radar if not any(abs((r.acquired_at - f).days) <= 2 * PAIR_DAYS for f in frozen)
    ]
    train = [r for r in radar if r.acquired_at.isoformat() < SPLIT]
    directions = {o: d for o, d in calibrate(train, outlines, lake).items() if d.usable}
    checks = []
    for crop in radar:
        pair = nearest(outlines, crop.acquired_at)
        if crop.acquired_at.isoformat() >= SPLIT and crop.orbit in directions and pair:
            if pair.mask.any():
                checks.append(still_there(crop, pair.mask, directions[crop.orbit]) is True)
    share = 100 * sum(checks) / len(checks) if checks else 0
    text = f"{len(directions)} usable directions, confirmed {sum(checks)} of {len(checks)}"
    results.append(("Radar", text, bool(checks) and share >= 80))

    print(f"Borith, optical method {METHOD_VERSION}\n")
    print("| Check | Result | Verdict |\n|---|---|---|")
    for name, text, passed in results:
        print(f"| {name} | {text} | {'pass' if passed else 'FAIL'} |")


if __name__ == "__main__":
    main()
