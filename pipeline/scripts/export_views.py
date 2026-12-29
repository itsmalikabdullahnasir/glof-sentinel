"""Save a late summer image and lake outline for each lake and year, for the website.

Usage: python pipeline/scripts/export_views.py

For each year it takes the reading of 1 August to 15 October that is closest to that season's
median area, from the trusted readings if there are any. A lone cloud shadow reading is therefore
not picked. Once the season is over the choice is final, so files rarely change. Writes
data/views/<slug>.json and data/views/<slug>_<year>.webp.
"""

import json
import statistics
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pystac_client
from fetch_crops import retry
from measure_all import MIN_READINGS, SEASON, trusted
from measure_lake import FIELDS
from PIL import Image
from pyproj import Transformer
from rasterio.features import shapes
from shapely import set_precision, transform
from shapely.geometry import MultiPolygon, mapping, shape
from weekly_update import read_rows, terrain_for

from glof_sentinel.lakes import UTM, load_lakes
from glof_sentinel.sentinel2 import STAC, Crop, read_crop
from glof_sentinel.water import measure

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data/views"
HAND_DRAWN = ROOT / "data/validation/hand_outlines.geojson"
FIRST_YEAR = 2025
WIDTH = 900  # pixels of the longer image side

to_wgs = Transformer.from_crs(UTM, 4326, always_xy=True).transform
to_utm = Transformer.from_crs(4326, UTM, always_xy=True).transform


def choose(rows: list[dict], year: int, over: bool) -> dict | None:
    """The reading closest to the season's median, or None if there are too few yet."""
    first, last = (f"{year}-{day}" for day in SEASON)
    season = [r for r in rows if r["status"] == "ok" and first <= r["date"] <= last]
    pool = trusted(season) or (season if over else [])
    if not pool or (not over and len(pool) < MIN_READINGS):
        return None
    median = statistics.median(float(r["area_km2"]) for r in pool)
    return min(pool, key=lambda r: (abs(float(r["area_km2"]) - median), -float(r["visible_pct"])))


def load_scene(scene_id: str, lake) -> Crop:
    path = ROOT / "data/raw/crops" / lake.slug / f"{scene_id}.npz"
    if path.exists():
        return Crop.load(path)
    client = pystac_client.Client.open(STAC)
    return read_crop(next(client.search(collections=["sentinel-2-l2a"], ids=[scene_id]).items()),
                     lake)  # fmt: skip


def picture(crop: Crop) -> Image.Image:
    rgb = np.nan_to_num(np.stack([crop.band(b) for b in ("B04", "B03", "B02")], axis=-1))
    bright = max(np.percentile(rgb, 98), 0.25)
    rgb = (255 * np.clip(rgb / bright, 0, 1) ** 0.7).astype("uint8")
    image = Image.fromarray(rgb)
    scale = WIDTH / max(image.size)
    return image.resize([round(v * scale) for v in image.size], Image.Resampling.BICUBIC)


def svg_path(outline: MultiPolygon, crop: Crop) -> str:
    """The outline in image coordinates, with the image 1000 units wide."""
    unit = 1000 / crop.scl.shape[1]
    parts = []
    for polygon in outline.geoms:
        for ring in (polygon.exterior, *polygon.interiors):
            points = [~crop.affine * p for p in ring.coords[:-1]]
            parts.append("M" + "L".join(f"{x * unit:.0f} {y * unit:.0f}" for x, y in points) + "Z")
    return "".join(parts)


def hand_drawn() -> dict[tuple[str, int], dict]:
    features = json.loads(HAND_DRAWN.read_text(encoding="utf-8"))["features"]
    return {(f["properties"]["lake"], int(f["properties"]["date"][:4])): f for f in features}


def view(lake, year: int, row: dict, final: bool, hand: dict | None) -> dict:
    crop = retry(load_scene, row["scene_id"], lake)
    if hand:
        outline = transform(shape(hand["geometry"]), to_utm, interleaved=False)
    else:
        mask = measure(crop, lake, terrain_for(lake)).mask
        found = shapes(mask.astype("uint8"), mask, transform=crop.affine)
        # Rounding the corners of the 10 m pixels by up to 7 m.
        outline = MultiPolygon([shape(g).simplify(7) for g, value in found if value])
    name = f"{lake.slug}_{year}.webp"
    picture(crop).save(OUT / name, quality=82, method=6)
    rows, cols = crop.scl.shape
    return {
        "date": row["date"], "area_km2": float(row["area_km2"]),
        "uncertainty_km2": float(row["uncertainty_km2"]), "confidence": row["confidence"],
        "by_hand": bool(hand), "scene_id": row["scene_id"], "final": final,
        "image": name, "aspect": round(cols / rows, 4), "path": svg_path(outline, crop),
        "outline": mapping(set_precision(transform(outline, to_wgs, interleaved=False), 1e-5)),
    }  # fmt: skip


def update(lake, hand: dict) -> int:
    path = OUT / f"{lake.slug}.json"
    views = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    rows = [
        dict(zip(FIELDS, r, strict=True))
        for r in read_rows(ROOT / f"data/observations/{lake.slug}.csv")
    ]
    today = datetime.now(UTC).date().isoformat()
    changed = 0
    for year in range(FIRST_YEAR, int(today[:4]) + 1):
        # Images can reach the archive late, so wait a month before the choice is final.
        over = today > f"{year}-11-15"
        if (old := views.get(str(year))) and (old["final"] or not over):
            continue
        drawn = hand.get((lake.slug, year))
        row = drawn["properties"] | {"visible_pct": 100} if drawn else choose(rows, year, over)
        if row:
            views[str(year)] = view(lake, year, row, over, drawn)
            changed += 1
    if changed:
        text = json.dumps(views, separators=(",", ":")) + "\n"
        path.write_text(text, encoding="utf-8", newline="\n")
    return changed


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    lakes, hand, failed = load_lakes(ROOT / "data/lakes.geojson"), hand_drawn(), 0

    def one(lake):
        try:
            return f"{update(lake, hand)} new"
        except Exception as error:  # noqa: BLE001  one lake must not stop the rest
            return error

    with ThreadPoolExecutor(3) as pool:
        for slug, result in zip(lakes, pool.map(one, lakes.values()), strict=True):
            failed += isinstance(result, Exception)
            print(f"{slug}: {result!r}")
    return bool(failed)


if __name__ == "__main__":
    sys.exit(main())
