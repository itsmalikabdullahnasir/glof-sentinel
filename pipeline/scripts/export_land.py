"""Save the land around each lake for the 3D page: heights and a late summer satellite picture.

Usage: python pipeline/scripts/export_land.py [slug ...]

Mountains do not change from week to week, so this is run by hand and not by the weekly job.
Writes data/land/<slug>.png (heights), data/land/<slug>.webp (picture) and data/land/land.json.
A height in metres is low + (red * 256 + green) / 10.
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import planetary_computer
import pystac_client
import rasterio
from affine import Affine
from fetch_crops import retry
from PIL import Image
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.features import geometry_mask
from rasterio.vrt import WarpedVRT
from scipy import ndimage
from shapely import transform
from shapely.geometry import shape
from weekly_update import terrain_for

from glof_sentinel.lakes import UTM, load_lakes
from glof_sentinel.sentinel2 import GDAL_OPTIONS, STAC, baseline, to_reflectance

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data/land"
GRID, PICTURE = 257, 1024
NEAREST, ROOM = 6000, 3000  # metres from the middle to the edge, and from the shore to the edge

to_utm = Transformer.from_crs(4326, UTM, always_xy=True).transform


def heights(terrain, x, y, half) -> np.ndarray:
    along = np.linspace(-half, half, GRID)
    col = (x + along - terrain.affine.c) / terrain.affine.a - 0.5
    row = (y - along - terrain.affine.f) / terrain.affine.e - 0.5
    rows, cols = np.meshgrid(row, col, indexing="ij")
    # Smoothed a little, because the mesh is coarser than the elevation model for big lakes.
    smooth = ndimage.gaussian_filter(terrain.height, max(0.5, half / GRID / 30))
    return ndimage.map_coordinates(smooth, [rows, cols], order=1, mode="nearest")


def photograph(scene_id, x, y, half) -> Image.Image:
    found = pystac_client.Client.open(STAC).search(collections=["sentinel-2-l2a"], ids=[scene_id])
    item = planetary_computer.sign(next(found.items()))
    affine = Affine(2 * half / PICTURE, 0, x - half, 0, -2 * half / PICTURE, y + half)
    grid = {"crs": UTM, "transform": affine, "height": PICTURE, "width": PICTURE}

    def read(name):
        with (
            rasterio.Env(**GDAL_OPTIONS),
            rasterio.open(item.assets[name].href) as src,
            WarpedVRT(src, resampling=Resampling.bilinear, **grid) as warped,
        ):
            return to_reflectance(warped.read(1), baseline(item))

    rgb = np.stack([read(b) for b in ("B04", "B03", "B02")], axis=-1)
    print(f"  {scene_id}: {np.isnan(rgb).mean():.1%} missing", flush=True)
    rgb = np.nan_to_num(rgb)
    # The same light for all lakes. Snow is far brighter than rock, so the top is rolled off.
    lit = np.clip(rgb / 0.42, 0, 2.2) ** 0.72
    return Image.fromarray((255 * np.clip(1.12 * lit / (0.45 + 0.75 * lit), 0, 1)).astype("uint8"))


def export(lake) -> dict:
    west, south, east, north = lake.grid_bounds()
    x, y = (west + east) / 2, (south + north) / 2
    half = max(NEAREST, max(east - west, north - south) / 2 + ROOM)
    views = json.loads((ROOT / f"data/views/{lake.slug}.json").read_text(encoding="utf-8"))
    view = views[max(views)]
    land = heights(terrain_for(lake), x, y, half)
    # Water is flat, but the elevation model is older than some lakes and rough on others.
    outline = transform(shape(view["outline"]), to_utm, interleaved=False)
    step = 2 * half / (GRID - 1)
    cells = Affine(step, 0, x - half - step / 2, 0, -step, y + half + step / 2)
    water = np.zeros(land.shape, bool)
    if not outline.is_empty:
        water = ~geometry_mask([outline], land.shape, cells, all_touched=True)
    level = float(np.median(land[water])) if water.any() else None
    spot = (0.5, 0.5)
    if water.any():
        land[water] = level
        # The point of the lake that is furthest from its shore, for the label and the camera.
        row, col = np.unravel_index(ndimage.distance_transform_edt(water).argmax(), water.shape)
        spot = (round(float(col) / (GRID - 1), 4), round(float(row) / (GRID - 1), 4))
    low = float(np.floor(land.min()))
    packed = np.round((land - low) * 10).astype("uint16")
    rgb = np.stack([packed >> 8, packed & 255, packed * 0], -1).astype("uint8")
    Image.fromarray(rgb).save(OUT / f"{lake.slug}.png", optimize=True)
    photo = OUT / f"{lake.slug}.webp"  # delete it to fetch a new one
    if not photo.exists():
        retry(photograph, view["scene_id"], x, y, half).save(photo, quality=80, method=6)
    with Image.open(photo) as image:
        small = image.resize((320, 320), Image.LANCZOS)
        small.save(OUT / f"{lake.slug}-small.webp", quality=72, method=6)
    lon, lat = Transformer.from_crs(UTM, 4326, always_xy=True).transform(x, y)
    return {
        "km": round(2 * half / 1000, 2), "low": low,
        "high": round(float(land.max())), "level": level and round(level),
        "spot": spot, "date": view["date"], "lon": round(lon, 5), "lat": round(lat, 5),
        # Where the smaller picture of the lake film lies on this square, from 0 to 1.
        "film": [round(v, 5) for v in ((west - x + half) / 2 / half, (y + half - north) / 2 / half,
                                      (east - west) / 2 / half, (north - south) / 2 / half)],
        "utm": [round(x), round(y), round(half)],
    }  # fmt: skip


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    lakes, index = load_lakes(ROOT / "data/lakes.geojson"), OUT / "land.json"
    done = json.loads(index.read_text(encoding="utf-8")) if index.exists() else {}
    wanted = [lakes[s] for s in sys.argv[1:] or lakes if s in lakes]
    settlements = json.loads((ROOT / "data/settlements.json").read_text(encoding="utf-8"))
    failed = 0

    def one(lake):
        try:
            return export(lake)
        except Exception as error:  # noqa: BLE001  one lake must not stop the rest
            return error

    with ThreadPoolExecutor(5) as pool:
        for lake, result in zip(wanted, pool.map(one, wanted), strict=True):
            if isinstance(result, Exception):
                failed += 1
                print(f"{lake.slug}: {result!r}")
                continue
            x, y, half = result.pop("utm")
            places = []
            for s in settlements.get(lake.slug, []):
                a, b = to_utm(s["lon"], s["lat"])
                u, v = (a - x + half) / 2 / half, (y + half - b) / 2 / half
                if 0.02 < u < 0.98 and 0.02 < v < 0.98:
                    places.append([s["name"], round(u, 4), round(v, 4)])
            done[lake.slug] = result | {"places": places}
            low, high = result["low"], result["high"]
            print(f"{lake.slug}: {result['km']} km wide, {low:.0f} to {high} m, {len(places)} places")
    out = json.dumps(dict(sorted(done.items())), separators=(",", ":"), ensure_ascii=False)
    index.write_text(out + "\n", encoding="utf-8", newline="\n")
    return bool(failed)


if __name__ == "__main__":
    sys.exit(main())
