"""Download Sentinel-2 crops of one or more lakes to data/raw/crops. Safe to stop and rerun.

Usage: python pipeline/scripts/fetch_crops.py 2024-12-30/2026-12-29 rama rupal ...

Where neighbouring image tiles both hold a lake, one is used. If cloud hides too much of the lake,
only the scene classification is saved, which is enough to record the scene as cloudy.
"""

import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pystac_client
from pyproj import Transformer
from shapely import transform
from shapely.geometry import box, mapping, shape

from glof_sentinel.lakes import UTM, load_lakes
from glof_sentinel.sentinel2 import STAC, newest_versions, one_per_pass, read_crop

ROOT = Path(__file__).resolve().parents[2]


def retry(action, *args):
    for attempt in range(3):
        try:
            return action(*args)
        except Exception:  # noqa: BLE001  network reads fail in many ways
            if attempt == 2:
                raise


def find_items(lake, period: str) -> list:
    """One item per acquisition whose footprint holds the whole crop."""
    to_wgs = Transformer.from_crs(UTM, 4326, always_xy=True).transform
    outline = transform(box(*lake.grid_bounds()), to_wgs, interleaved=False)
    found = pystac_client.Client.open(STAC).search(
        collections=["sentinel-2-l2a"], intersects=mapping(outline), datetime=period
    )
    whole = [i for i in found.items() if shape(i.geometry).contains(outline)]
    return one_per_pass(newest_versions(whole))


def main(period: str, slugs: list[str]) -> int:
    lakes = load_lakes(ROOT / "data/lakes.geojson")
    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(lambda s: retry(find_items, lakes[s], period), slugs))
    jobs = []
    for slug, items in zip(slugs, found, strict=True):
        folder = ROOT / "data/raw/crops" / slug
        folder.mkdir(parents=True, exist_ok=True)
        todo = [i for i in items if not (folder / f"{i.id}.npz").exists()]
        jobs += [(i, lakes[slug], folder / f"{i.id}.npz") for i in todo]
        print(f"{slug}: {len(items)} acquisitions, {len(todo)} to fetch", flush=True)

    def fetch(job):
        item, lake, path = job
        try:
            retry(lambda: read_crop(item, lake, skip_cloudy=True).save(path))
        except Exception as error:  # noqa: BLE001
            return f"{path.parent.name} {item.id}: {error}"

    with ThreadPoolExecutor(32) as pool:
        failures = [f for f in pool.map(fetch, jobs) if f]
    print(f"done, {len(failures)} failed", *failures, sep="\n")
    return bool(failures)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2:]))
