"""Move each sample lake's outline onto dry ground nearby, as places where any lake is false.

Writes data/validation/dry_sites.geojson. Uses elevation and map data only, never an image.
Rules are in docs/shadow-protocol.md.
"""

import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import planetary_computer
import pystac_client
import rasterio
from fetch_terrain import WINDOW_M
from pyproj import Transformer
from rasterio.features import geometry_mask
from rasterio.vrt import WarpedVRT
from scipy import signal
from shapely import transform
from shapely.affinity import translate
from shapely.geometry import mapping
from shapely.strtree import STRtree

from glof_sentinel.inventory import load_inventory
from glof_sentinel.lakes import UTM, load_lakes
from glof_sentinel.sentinel2 import GDAL_OPTIONS, STAC
from glof_sentinel.terrain import PIXEL, Terrain, scene_shadow

ROOT = Path(__file__).resolve().parents[2]
SAMPLE = ROOT / "data/validation/sample_lakes.geojson"
MIDWINTER = datetime(2021, 12, 21, 5, 50, tzinfo=UTC)
STEP_M = 90
MAX_SLOPE = 25
MIN_SHADED = 0.5
PER_KIND = 2


def water_ever_seen(affine, shape) -> np.ndarray:
    """JRC surface water map, 1984-2020: true where water was ever recorded, or not mapped."""
    west, north = affine.c, affine.f
    east, south = affine * (shape[1], shape[0])
    box = Transformer.from_crs(UTM, 4326, always_xy=True).transform_bounds(west, south, east, north)
    seen = np.zeros(shape, bool)
    grid = {"crs": UTM, "transform": affine, "height": shape[0], "width": shape[1]}
    items = pystac_client.Client.open(STAC).search(collections=["jrc-gsw"], bbox=box).items()
    for item in items:
        href = planetary_computer.sign(item).assets["extent"].href
        with (
            rasterio.Env(**GDAL_OPTIONS),
            rasterio.open(href) as src,
            WarpedVRT(src, **grid) as warped,
        ):
            seen |= warped.read(1) > 0  # 1 is water, 255 is no data
    return seen


def share(values: np.ndarray, footprint: np.ndarray) -> np.ndarray:
    """Mean of values under the footprint centred on every cell."""
    total = signal.fftconvolve(values.astype(float), footprint[::-1, ::-1].astype(float), "same")
    return total / footprint.sum()


def pick(lake, outlines: STRtree) -> list[dict]:
    terrain = Terrain.load(ROOT / f"data/raw/terrain/{lake.slug}.npz")
    west, south, east, north = lake.grid_bounds(WINDOW_M)
    affine = terrain.affine
    fall = np.gradient(terrain.height, PIXEL)
    slope = np.degrees(np.arctan(np.hypot(*fall)))
    # Only the window is searched; the terrain further out just casts shadows.
    left, right = (int((x - affine.c) / PIXEL) for x in (west, east))
    top, bottom = (int((affine.f - y) / PIXEL) for y in (north, south))
    slope = slope[top:bottom, left:right]
    affine = affine * rasterio.Affine.translation(left, top)
    shaded = scene_shadow(terrain, MIDWINTER, affine, slope.shape) > 0
    wet = water_ever_seen(affine, slope.shape)

    # The footprint is the lake's search area on the terrain grid, centred on its bounding box.
    x0, y0, x1, y1 = lake.extent.bounds
    half_w, half_h = (int(np.ceil(d / 2 / PIXEL)) for d in (x1 - x0, y1 - y0))
    centre = ((x0 + x1) / 2, (y0 + y1) / 2)
    corner = rasterio.Affine(
        PIXEL, 0, centre[0] - (half_w + 0.5) * PIXEL, 0, -PIXEL, centre[1] + (half_h + 0.5) * PIXEL
    )
    size = (2 * half_h + 1, 2 * half_w + 1)
    footprint = ~geometry_mask([lake.extent], size, corner, all_touched=True)
    mean_slope, shade = share(slope, footprint), share(shaded, footprint)
    dry = share(wet, footprint) < 0.5 / footprint.sum()

    candidates = []
    # The whole crop, 300 m wider than the search area, must fit inside the window.
    for x in np.arange(west + 320 + (x1 - x0) / 2, east - 320 - (x1 - x0) / 2, STEP_M):
        for y in np.arange(south + 320 + (y1 - y0) / 2, north - 320 - (y1 - y0) / 2, STEP_M):
            col, row = int((x - affine.c) / PIXEL), int((affine.f - y) / PIXEL)
            if dry[row, col] and mean_slope[row, col] < MAX_SLOPE:
                candidates.append((mean_slope[row, col], shade[row, col], x, y))
    candidates.sort()
    chosen = []
    for kind, needed in (("shady", MIN_SHADED), ("any", 0)):
        count = 0
        for steep, dark, x, y in candidates:
            if count == PER_KIND:
                break
            if dark < needed:
                continue
            site = translate(lake.extent, x - centre[0], y - centre[1])
            clash = site.intersects(lake.extent) or any(site.intersects(c["site"]) for c in chosen)
            if clash or len(outlines.query(site, predicate="intersects")):
                continue
            count += 1
            chosen.append({"site": site, "kind": kind, "slope": steep, "shade": dark})
    return chosen


def main():
    lakes = load_lakes(SAMPLE)
    rows = [f["properties"] for f in json.loads(SAMPLE.read_text("utf-8"))["features"]]
    outlines = STRtree(list(load_inventory(ROOT / "data/raw/HKH-PK.zip")[1].values()))
    with ThreadPoolExecutor(8) as pool:
        picked = list(pool.map(lambda r: pick(lakes[r["slug"]], outlines), rows))
    to_wgs = Transformer.from_crs(UTM, 4326, always_xy=True).transform
    features, counts = [], {}
    for row, sites in zip(rows, picked, strict=True):
        for number, found in enumerate(sites, 1):
            shape = found["site"]
            outline = transform(shape, lambda x, y: np.round(to_wgs(x, y), 6), interleaved=False)
            point = shape.representative_point()
            lon, lat = to_wgs(point.x, point.y)
            properties = {
                "slug": f"{row['slug']}-dry{number}",
                "lake": row["slug"],
                "split": row["split"],
                "kind": found["kind"],
                "slope_deg": round(float(found["slope"]), 1),
                "midwinter_shade": round(float(found["shade"]), 2),
                "seed_lon": round(lon, 6),
                "seed_lat": round(lat, 6),
            }
            key = (row["split"], found["kind"])
            counts[key] = counts.get(key, 0) + 1
            features.append(
                {"type": "Feature", "geometry": mapping(outline), "properties": properties}
            )
    text = json.dumps({"type": "FeatureCollection", "features": features})
    out = ROOT / "data/validation/dry_sites.geojson"
    out.write_text(text.replace('{"type": "Feature"', '\n{"type": "Feature"') + "\n", "utf-8")
    print(counts, "lakes without a site:", sum(not p for p in picked))


if __name__ == "__main__":
    main()
