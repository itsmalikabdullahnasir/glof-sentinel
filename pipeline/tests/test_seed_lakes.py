import json
from pathlib import Path

import pytest
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[2]
LAKES = json.loads((ROOT / "data/lakes.geojson").read_text(encoding="utf-8"))["features"]
INVENTORY = ROOT / "data/raw/HKH-PK.zip"


def test_twenty_unique_lakes():
    assert len({f["properties"]["slug"] for f in LAKES}) == len(LAKES) == 20


@pytest.mark.parametrize("lake", LAKES, ids=lambda f: f["properties"]["slug"])
def test_extent_is_valid_and_contains_seed(lake):
    props, extent = lake["properties"], shape(lake["geometry"])
    assert extent.geom_type == "Polygon" and extent.is_valid
    assert extent.contains(Point(props["seed_lon"], props["seed_lat"]))
    west, south, east, north = extent.bounds
    assert 71 < west < east < 78 and 34.5 < south < north < 37.5


@pytest.mark.skipif(not INVENTORY.exists(), reason="inventory not downloaded")
def test_inventory_uses_projection_from_file():
    from glof_sentinel.inventory import load_inventory

    crs, lakes = load_inventory(INVENTORY)
    assert crs.to_epsg() == 32643
    assert len(lakes) == 8808
    assert all(g.is_valid for g in lakes.values())
    assert sum(g.area for g in lakes.values()) / 1e6 == pytest.approx(136.4, abs=0.5)
