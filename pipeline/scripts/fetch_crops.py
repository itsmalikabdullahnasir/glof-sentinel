"""Download Sentinel-2 crops of one lake to data/raw/crops. Safe to stop and rerun.

Usage: python pipeline/scripts/fetch_crops.py shisper 2018-10-01/2024-09-30 43SDA
"""

import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from pyproj import Transformer

from glof_sentinel.lakes import UTM, load_lakes
from glof_sentinel.sentinel2 import read_crop, search

ROOT = Path(__file__).resolve().parents[2]


def main(slug: str, period: str, tile: str) -> int:
    lake = load_lakes(ROOT / "data/lakes.geojson")[slug]
    folder = ROOT / "data/raw/crops" / slug
    folder.mkdir(parents=True, exist_ok=True)
    lon, lat = Transformer.from_crs(UTM, 4326, always_xy=True).transform(lake.seed.x, lake.seed.y)
    items = search(lake, lon, lat, period, tile)
    todo = [i for i in items if not (folder / f"{i.id}.npz").exists()]
    print(f"{len(items)} acquisitions, {len(todo)} to fetch", flush=True)

    def fetch(item):
        for attempt in range(3):
            try:
                read_crop(item, lake).save(folder / f"{item.id}.npz")
                return None
            except Exception as error:  # noqa: BLE001  network reads fail in many ways
                if attempt == 2:
                    return f"{item.id}: {error}"

    with ThreadPoolExecutor(32) as pool:
        failures = [f for f in pool.map(fetch, todo) if f]
    print(f"done, {len(failures)} failed", *failures, sep="\n")
    return bool(failures)


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:4]))
