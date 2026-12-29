"""Draw 60 random inventory lakes and split them into 30 design and 30 test lakes.

Writes data/validation/sample_lakes.geojson. Each polygon is the search area: the inventory
outline plus 100 m. Run once; the seed is fixed so the draw can be checked.
"""

import json
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import transform
from shapely.geometry import mapping

from glof_sentinel.inventory import load_inventory
from glof_sentinel.lakes import UTM

ROOT = Path(__file__).resolve().parents[2]
SEED = 20261229
SIZES = {"small": (0.01, 0.03), "medium": (0.03, 0.1), "large": (0.1, 99)}  # km²
PER_SIZE = 20
MIN_SPACING_M = 5000
ALREADY_USED = {6007, 5558, 5559}  # Karambar, Attabad, Borith


def main():
    _, inventory = load_inventory(ROOT / "data/raw/HKH-PK.zip")
    rng = np.random.default_rng(SEED)
    to_wgs = Transformer.from_crs(UTM, 4326, always_xy=True).transform
    chosen = [inventory[i].centroid for i in ALREADY_USED]
    features = []
    for size, (low, high) in SIZES.items():
        pool = [i for i, g in sorted(inventory.items()) if low <= g.area / 1e6 < high]
        picked = []
        for number in rng.permutation(pool):
            centre = inventory[number].centroid
            if number in ALREADY_USED or any(centre.distance(c) < MIN_SPACING_M for c in chosen):
                continue
            chosen.append(centre)
            picked.append(int(number))
            if len(picked) == PER_SIZE:
                break
        for order, number in enumerate(picked):  # picked is already in random order
            lake = inventory[number]
            extent = lake.buffer(100).simplify(5)
            if extent.geom_type != "Polygon":
                extent = extent.convex_hull
            seed = lake.representative_point()
            lon, lat = to_wgs(seed.x, seed.y)
            outline = transform(extent, lambda x, y: np.round(to_wgs(x, y), 6), interleaved=False)
            properties = {
                "slug": f"inv{number}",
                "inventory_id": number,
                "split": "design" if order % 2 == 0 else "test",
                "size": size,
                "inventory_km2": round(lake.area / 1e6, 5),
                "seed_lon": round(lon, 6),
                "seed_lat": round(lat, 6),
            }
            features.append(
                {"type": "Feature", "geometry": mapping(outline), "properties": properties}
            )
    out = ROOT / "data/validation/sample_lakes.geojson"
    text = json.dumps({"type": "FeatureCollection", "features": features}, indent=None)
    out.write_text(text.replace('{"type": "Feature"', '\n{"type": "Feature"') + "\n", "utf-8")
    for split in ("design", "test"):
        rows = [f["properties"] for f in features if f["properties"]["split"] == split]
        print(split, len(rows), "lakes,", round(sum(r["inventory_km2"] for r in rows), 2), "km²")


if __name__ == "__main__":
    main()
