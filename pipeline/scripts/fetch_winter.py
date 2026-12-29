"""Download winter Sentinel-2 crops around the design or test lakes. Safe to rerun.

Each crop reaches 2 km past the lake, so it also holds the lake's dry sites.
Usage: python pipeline/scripts/fetch_winter.py design|test
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from pathlib import Path

import numpy as np
import pystac_client
from fetch_sample import retry
from fetch_terrain import WINDOW_M
from pyproj import Transformer
from shapely import transform
from shapely.geometry import box, mapping, shape

from glof_sentinel.lakes import UTM, load_lakes
from glof_sentinel.sentinel2 import STAC, newest_versions, read_crop

ROOT = Path(__file__).resolve().parents[2]
SAMPLE = ROOT / "data/validation/sample_lakes.geojson"
PERIOD = {"design": "2020-11-01/2021-03-31", "test": "2021-11-01/2022-03-31"}
MAX_TILE_CLOUD = 50
PER_LAKE = 10


def find_items(window, period) -> list:
    """Up to ten acquisitions that cover the window, spread evenly over the winter."""
    to_wgs = Transformer.from_crs(UTM, 4326, always_xy=True).transform
    outline = transform(window, to_wgs, interleaved=False)
    found = pystac_client.Client.open(STAC).search(
        collections=["sentinel-2-l2a"],
        intersects=mapping(outline),
        datetime=period,
        query={"eo:cloud_cover": {"lt": MAX_TILE_CLOUD}},
    )
    whole = [i for i in found.items() if shape(i.geometry).contains(outline)]
    by_time = {}
    for item in newest_versions(whole):  # neighbouring tiles repeat the same acquisition
        by_time.setdefault(item.datetime, item)
    items = list(by_time.values())
    if len(items) <= PER_LAKE:
        return items
    return [items[i] for i in np.linspace(0, len(items) - 1, PER_LAKE).round().astype(int)]


def main(split: str) -> int:
    lakes = load_lakes(SAMPLE)
    features = json.loads(SAMPLE.read_text("utf-8"))["features"]
    slugs = [f["properties"]["slug"] for f in features if f["properties"]["split"] == split]
    windows = [box(*lakes[s].grid_bounds(WINDOW_M)) for s in slugs]
    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(lambda w: retry(find_items, w, PERIOD[split]), windows))
    jobs = []
    for slug, window, items in zip(slugs, windows, found, strict=True):
        folder = ROOT / "data/raw/winter" / split / slug
        folder.mkdir(parents=True, exist_ok=True)
        # read_crop adds a 300 m margin of its own, so ask for that much less.
        area = replace(lakes[slug], extent=window.buffer(-300, join_style="mitre"))
        jobs += [(i, area, folder / f"{i.id}.npz") for i in items]
    todo = [j for j in jobs if not j[2].exists()]
    print(f"{split}: {len(jobs)} scenes for {len(slugs)} lakes, {len(todo)} to fetch", flush=True)

    def fetch(job):
        item, area, path = job
        try:
            retry(read_crop, item, area).save(path)
        except Exception as error:  # noqa: BLE001
            return f"{path.parent.name} {item.id}: {error}"

    with ThreadPoolExecutor(24) as pool:
        failures = [f for f in pool.map(fetch, todo) if f]
    print(f"{split}: done, {len(failures)} failed", *failures, sep="\n")
    return bool(failures)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
