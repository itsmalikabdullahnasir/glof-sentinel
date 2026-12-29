"""Add the 14 lakes chosen in December 2026 to data/lakes.geojson. Safe to rerun.

All are on the list of potentially dangerous glacial lakes monitored by SUPARCO. That list gives
areas and a map but no coordinates, so each was matched to the 2020 inventory by position and area.
"""

import json
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import transform
from shapely.geometry import Polygon, mapping

from glof_sentinel.inventory import load_inventory
from glof_sentinel.lakes import UTM

ROOT = Path(__file__).resolve().parents[2]
LAKES = ROOT / "data/lakes.geojson"
CHITRAL, GB = "Chitral", "Gilgit-Baltistan"
INVENTORY = "HKH-PK-2020 inventory (doi:10.5281/zenodo.15476013, CC BY 4.0)"

# slug, name, region, SUPARCO number, inventory number, metres around the outline
FROM_INVENTORY = [
    ("lashkargaz", "Lake near Lashkargaz", CHITRAL, 118, 5964, 100),
    ("bashkar-gol", "Bashkar Gol Chatt", CHITRAL, 99, 828, 100),
    ("zhagi-chhat", "Zhagi Chhat", CHITRAL, 131, 813, 100),
    ("suroor-ojorik", "Suroor Ojorik", CHITRAL, 112, 402, 150),  # has grown since 2020
    ("madak-lasht", "Lake near Madak Lasht", CHITRAL, 90, 808, 100),
    ("darband", "Lake near Darband", CHITRAL, 79, 441, 100),
    ("darkut", "Lake near Darkut", GB, 62, 6044, 100),
    ("atro-sar", "Atro Sar", GB, 59, 6043, 100),
    ("chatorkhand", "Lake near Chatorkhand", GB, 60, 6879, 100),
    ("khukhush", "Khukhush Lake", GB, 97, 944, 100),
    ("rama", "Rama Lake", GB, 74, 141, 100),
    ("rupal", "Rupal valley lake", GB, 66, 140, 100),
    ("kharmang", "Lake in upper Kharmang", GB, 71, 2294, 100),
]
# Drawn by hand around the shore on 4 October 2026. It stops at the glacier front of that day,
# because the method mistakes bare glacier ice for water.
CHATIBOI = [
    (73.2815, 36.8150), (73.2835, 36.8157), (73.2868, 36.8156), (73.2890, 36.8152),
    (73.2902, 36.8167), (73.2914, 36.8169), (73.2927, 36.8163), (73.2939, 36.8148),
    (73.2930, 36.8130), (73.2915, 36.8132), (73.2895, 36.8130), (73.2880, 36.8121),
    (73.2868, 36.8109), (73.2857, 36.8105), (73.2840, 36.8121), (73.2818, 36.8130),
]  # fmt: skip
CHATIBOI_SOURCE = (
    "Drawn by hand on Sentinel-2 scene of 2026-10-04, up to the glacier front of that day"
)

to_wgs = Transformer.from_crs(UTM, 4326, always_xy=True).transform


def feature(slug, name, region, number, extent, seed, source, lake_type="other_glacial") -> dict:
    properties = {
        "slug": slug, "name": name, "region": region, "lake_type": lake_type, "is_control": False,
        "seed_lon": round(seed[0], 4), "seed_lat": round(seed[1], 4), "extent_source": source,
        "suparco_id": number,
    }  # fmt: skip
    return {"type": "Feature", "geometry": mapping(extent), "properties": properties}


def main():
    _, inventory = load_inventory(ROOT / "data/raw/HKH-PK.zip")
    seed = Polygon(CHATIBOI).representative_point()
    added = [
        feature("chatiboi", "Chatiboi Glacier lake", CHITRAL, 3, Polygon(CHATIBOI),
                (seed.x, seed.y), CHATIBOI_SOURCE, "proglacial")
    ]  # fmt: skip
    for slug, name, region, number, inventory_id, margin in FROM_INVENTORY:
        outline = inventory[inventory_id]
        extent = outline.buffer(margin).simplify(5)
        extent = transform(extent, lambda x, y: np.round(to_wgs(x, y), 6), interleaved=False)
        point = outline.representative_point()
        added.append(
            feature(slug, name, region, number, extent, to_wgs(point.x, point.y), INVENTORY)
        )
    data = json.loads(LAKES.read_text(encoding="utf-8"))
    new = {f["properties"]["slug"] for f in added}
    data["features"] = [f for f in data["features"] if f["properties"]["slug"] not in new] + added
    LAKES.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(len(data["features"]), "lakes")


if __name__ == "__main__":
    main()
