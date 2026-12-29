"""Download autumn 2020 Sentinel-2 crops for the design or test lakes. Safe to rerun.

Usage: python pipeline/scripts/fetch_sample.py design|test
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pystac_client
from shapely.geometry import mapping, shape

from glof_sentinel.lakes import load_lakes
from glof_sentinel.sentinel2 import STAC, newest_versions, read_crop

ROOT = Path(__file__).resolve().parents[2]
SAMPLE = ROOT / "data/validation/sample_lakes.geojson"
PERIOD = "2020-08-20/2020-10-10"
MAX_TILE_CLOUD = 80


def retry(action, *args):
    for attempt in range(3):
        try:
            return action(*args)
        except Exception:  # noqa: BLE001  network reads fail in many ways
            if attempt == 2:
                raise


def find_items(outline) -> list:
    """One item per acquisition whose footprint holds the whole search area."""
    found = pystac_client.Client.open(STAC).search(
        collections=["sentinel-2-l2a"],
        intersects=mapping(outline),
        datetime=PERIOD,
        query={"eo:cloud_cover": {"lt": MAX_TILE_CLOUD}},
    )
    whole = [i for i in found.items() if shape(i.geometry).contains(outline)]
    by_time = {}
    for item in newest_versions(whole):  # neighbouring tiles repeat the same acquisition
        by_time.setdefault(item.datetime, item)
    return list(by_time.values())


def main(split: str) -> int:
    lakes = load_lakes(SAMPLE)
    rows = [
        (f["properties"]["slug"], shape(f["geometry"]))
        for f in json.loads(SAMPLE.read_text("utf-8"))["features"]
        if f["properties"]["split"] == split
    ]
    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(lambda row: retry(find_items, row[1]), rows))
    jobs = []
    for (slug, _), items in zip(rows, found, strict=True):
        folder = ROOT / "data/raw/sample" / split / slug
        folder.mkdir(parents=True, exist_ok=True)
        jobs += [(i, lakes[slug], folder / f"{i.id}.npz") for i in items]
    todo = [j for j in jobs if not j[2].exists()]
    print(f"{split}: {len(jobs)} scenes for {len(rows)} lakes, {len(todo)} to fetch", flush=True)

    def fetch(job):
        item, lake, path = job
        try:
            retry(read_crop, item, lake).save(path)
        except Exception as error:  # noqa: BLE001
            return f"{path.parent.name} {item.id}: {error}"

    with ThreadPoolExecutor(20) as pool:
        failures = [f for f in pool.map(fetch, todo) if f]
    print(f"{split}: done, {len(failures)} failed", *failures, sep="\n")
    return bool(failures)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
