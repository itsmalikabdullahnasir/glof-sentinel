"""Test the method on Karambar and Attabad against the September 2020 inventory outlines.

Pass mark, set before the first run: for each lake, the median area of high and medium
confidence scenes from 15 August to 15 October 2020 is within 15% of the inventory area.
"""

import statistics
from pathlib import Path

from fetch_terrain import terrain_for
from rasterio.features import geometry_mask

from glof_sentinel.inventory import load_inventory
from glof_sentinel.lakes import load_lakes
from glof_sentinel.sentinel2 import Crop
from glof_sentinel.water import METHOD_VERSION, measure

ROOT = Path(__file__).resolve().parents[2]
INVENTORY_IDS = {"karambar": 6007, "attabad": 5558}
FIRST, LAST = "2020-08-15", "2020-10-15"
PASS_PCT = 15


def main():
    _, inventory = load_inventory(ROOT / "data/raw/HKH-PK.zip")
    lakes = load_lakes(ROOT / "data/lakes.geojson")
    print(f"Method {METHOD_VERSION}\n")
    print("| Lake | Date | Status | Measured km² | Confidence | Error | Overlap (IoU) |")
    print("|---|---|---|---|---|---|---|")
    summary = []
    for slug, number in INVENTORY_IDS.items():
        truth, usable, terrain = inventory[number], [], terrain_for(slug)
        crops = [
            Crop.load(p) for p in (ROOT / "data/raw/crops" / slug).glob("S2?_MSIL2A_2020*.npz")
        ]
        for crop in sorted(crops, key=lambda c: c.acquired_at):
            day = crop.acquired_at.date().isoformat()
            if not FIRST <= day <= LAST:
                continue
            m = measure(crop, lakes[slug], terrain)
            if m.status != "ok":
                print(f"| {slug} | {day} | {m.status} | | | | |")
                continue
            reference = ~geometry_mask([truth], m.mask.shape, crop.affine)
            iou = (m.mask & reference).sum() / (m.mask | reference).sum()
            error = 100 * (m.area_m2 - truth.area) / truth.area
            print(
                f"| {slug} | {day} | ok | {m.area_m2 / 1e6:.3f} ± {m.uncertainty_m2 / 1e6:.3f} "
                f"| {m.confidence} | {error:+.1f}% | {iou:.2f} |"
            )
            if m.confidence != "low":
                usable.append((m.area_m2, iou))
        summary.append((slug, truth.area, usable))
    print("\n| Lake | Inventory km² | Scenes used | Median km² | Error | Median IoU | Result |")
    print("|---|---|---|---|---|---|---|")
    for slug, truth, usable in summary:
        if not usable:
            print(f"| {slug} | {truth / 1e6:.3f} | 0 | | | | no usable scene |")
            continue
        area = statistics.median(a for a, _ in usable)
        error = 100 * (area - truth) / truth
        print(
            f"| {slug} | {truth / 1e6:.3f} | {len(usable)} | {area / 1e6:.3f} | {error:+.1f}% "
            f"| {statistics.median(i for _, i in usable):.2f} "
            f"| {'pass' if abs(error) <= PASS_PCT else 'FAIL'} |"
        )


if __name__ == "__main__":
    main()
