"""Build data/lakes.geojson: seed points and maximum extents for the first six lakes.

Extents come from the 2020 inventory where it has the lake, otherwise from a clear
Sentinel-2 scene chosen by eye. Overlays are written to output/ for a visual check.
"""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import planetary_computer as pc
import pystac_client
import rasterio
from PIL import Image, ImageDraw
from pyproj import Transformer
from rasterio.features import shapes
from rasterio.windows import from_bounds
from shapely import transform
from shapely.geometry import Point, box, mapping, shape

from glof_sentinel.inventory import load_inventory

ROOT = Path(__file__).resolve().parents[2]
UTM = 32643
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"

# clip: west, south, east, north. Stops the outline running along connected rivers.
LAKES = [
    dict(slug="shisper", name="Shisper", lon=74.5682, lat=36.3583, type="ice_dammed",
         control=False, scene="S2B_MSIL2A_20220505T054639_R048_T43SDA_20220505T202040",
         # In May 2019 the lake reached further up the valley than in 2022.
         also="S2B_MSIL2A_20190531T054649_R048_T43SDA_20201006T203905",
         clip=(74.548, 36.350, 74.5745, 36.370), buffer_m=50),
    dict(slug="passu", name="Passu", lon=74.8801, lat=36.4574, type="proglacial",
         control=False, scene="S2C_MSIL2A_20260817T054631_R048_T43SDA_20260817T085418",
         clip=(74.868, 36.451, 74.890, 36.463), buffer_m=100),
    dict(slug="badswat", name="Badswat", lon=74.0354, lat=36.5469, type="debris_dammed",
         control=False, scene="S2C_MSIL2A_20260817T054631_R048_T43SDA_20260817T085418",
         clip=(74.026, 36.541, 74.046, 36.555), buffer_m=100),
    dict(slug="karambar", name="Karambar", lon=73.7012, lat=36.8784, type="other_glacial",
         control=False, scene="S2C_MSIL2A_20260827T054631_R048_T43SCA_20260827T085311",
         inventory_id=6007, buffer_m=100),
    dict(slug="attabad", name="Attabad", lon=74.8500, lat=36.3116, type="landslide_dammed",
         control=True, scene="S2C_MSIL2A_20260817T054631_R048_T43SDA_20260817T085418",
         inventory_id=5558, buffer_m=100),
    dict(slug="borith", name="Borith", lon=74.8626, lat=36.4302, type="other_glacial",
         control=True, scene="S2C_MSIL2A_20260817T054631_R048_T43SDA_20260817T085418",
         inventory_id=5559, buffer_m=100),
]  # fmt: skip

to_utm = Transformer.from_crs(4326, UTM, always_xy=True).transform
to_wgs = Transformer.from_crs(UTM, 4326, always_xy=True).transform


def read_crop(item, bounds):
    """Read B08, B04 and B03 reflectance for UTM bounds."""

    def band(name):
        with rasterio.open(item.assets[name].href) as src:
            assert src.crs.to_epsg() == UTM
            window = from_bounds(*bounds, src.transform).round_offsets().round_lengths()
            return src.read(1, window=window).astype(float), src.window_transform(window)

    with ThreadPoolExecutor(3) as pool:
        bands = list(pool.map(band, ("B08", "B04", "B03")))
    # Processing baseline 04.00 and later adds an offset of 1000 to every value.
    offset = 1000 if float(item.properties["s2:processing_baseline"]) >= 4 else 0
    return np.stack([(b - offset) / 10000 for b, _ in bands]), bands[0][1]


def water_outline(refl, affine, clip):
    """Outline of the largest NDWI > 0 body in the clip box, after removing thin channels."""
    nir, _, green = refl
    water = (green - nir) / np.maximum(green + nir, 1e-3) > 0
    parts = [shape(g) for g, v in shapes(water.astype("uint8"), water, transform=affine) if v]
    clipped = [p.intersection(clip) for p in parts if p.intersects(clip)]
    lake = max(clipped, key=lambda p: p.area)
    opened = lake.buffer(-15).buffer(15)
    if opened.geom_type == "MultiPolygon":
        opened = max(opened.geoms, key=lambda p: p.area)
    return opened


def build(job):
    lake, items, inventory = job
    item = items[lake["scene"]]
    seed = Point(to_utm(lake["lon"], lake["lat"]))
    if "inventory_id" in lake:
        outline = inventory[lake["inventory_id"]]
        view = outline.buffer(500).bounds
        refl, affine = read_crop(item, view)
        source = "HKH-PK-2020 inventory (doi:10.5281/zenodo.15476013, CC BY 4.0)"
    else:
        clip = transform(box(*lake["clip"]), to_utm, interleaved=False)
        view = clip.buffer(500).bounds
        refl, affine = read_crop(item, view)
        outline = water_outline(refl, affine, clip)
        source = f"Sentinel-2 scene {lake['scene']}"
        if "also" in lake:
            other = water_outline(*read_crop(items[lake["also"]], view), clip)
            outline = outline.union(other)
            source += f" and {lake['also']}"
    extent = outline.buffer(lake["buffer_m"]).simplify(5)
    if extent.geom_type == "MultiPolygon":
        extent = max(extent.geoms, key=lambda p: p.area)
    assert extent.contains(seed), f"{lake['slug']}: seed point is outside the extent"

    rgb = (np.clip(np.moveaxis(refl, 0, -1) / 0.4, 0, 1) * 255).astype("uint8")
    scale = max(1, 700 // max(rgb.shape[:2]))
    img = Image.fromarray(rgb).resize((rgb.shape[1] * scale, rgb.shape[0] * scale))
    draw = ImageDraw.Draw(img)

    def px(x, y):
        col, row = ~affine * (x, y)
        return col * scale, row * scale

    for geom, colour in ((extent, "yellow"), (outline, "lime")):
        for poly in getattr(geom, "geoms", [geom]):
            draw.line([px(*c[:2]) for c in poly.exterior.coords], fill=colour, width=2)
    cx, cy = px(seed.x, seed.y)
    draw.ellipse((cx - 4, cy - 4, cx + 4, cy + 4), fill="magenta")
    img.save(ROOT / "output" / f"seed_{lake['slug']}.png")

    print(f"{lake['slug']:9} outline {outline.area / 1e6:.3f} km2, extent {extent.area / 1e6:.3f}")
    extent_wgs = transform(extent, lambda x, y: np.round(to_wgs(x, y), 6), interleaved=False)
    return {
        "type": "Feature",
        "geometry": mapping(extent_wgs),
        "properties": {
            "slug": lake["slug"], "name": lake["name"], "region": "Gilgit-Baltistan",
            "lake_type": lake["type"], "is_control": lake["control"],
            "seed_lon": lake["lon"], "seed_lat": lake["lat"], "extent_source": source,
        },
    }  # fmt: skip


def main():
    (ROOT / "output").mkdir(exist_ok=True)
    _, inventory = load_inventory(ROOT / "data/raw/HKH-PK.zip")
    client = pystac_client.Client.open(STAC, modifier=pc.sign_inplace)
    ids = sorted({lake[k] for lake in LAKES for k in ("scene", "also") if k in lake})
    items = {i.id: i for i in client.search(collections=["sentinel-2-l2a"], ids=ids).items()}
    with ThreadPoolExecutor(5) as pool:
        features = list(pool.map(build, [(lk, items, inventory) for lk in LAKES]))
    text = json.dumps({"type": "FeatureCollection", "features": features}, indent=1)
    (ROOT / "data/lakes.geojson").write_text(text + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
