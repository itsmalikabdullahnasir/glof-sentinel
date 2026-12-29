"""Load lake seed points and search areas from data/lakes.geojson."""

import json
from dataclasses import dataclass
from pathlib import Path

from pyproj import Transformer
from shapely import transform
from shapely.geometry import Point, Polygon, shape

UTM = 32643


@dataclass(frozen=True)
class Lake:
    slug: str
    seed: Point  # UTM 43N
    extent: Polygon  # UTM 43N

    def grid_bounds(self, margin: float = 300) -> tuple[float, float, float, float]:
        """Extent plus a margin, snapped to 20 m so all Sentinel-2 bands line up."""
        west, south, east, north = self.extent.buffer(margin).bounds
        return (west // 20 * 20, south // 20 * 20, -(-east // 20) * 20, -(-north // 20) * 20)


def load_lakes(path: Path) -> dict[str, Lake]:
    project = Transformer.from_crs(4326, UTM, always_xy=True).transform
    lakes = {}
    for feature in json.loads(path.read_text(encoding="utf-8"))["features"]:
        props = feature["properties"]
        lakes[props["slug"]] = Lake(
            slug=props["slug"],
            seed=Point(project(props["seed_lon"], props["seed_lat"])),
            extent=transform(shape(feature["geometry"]), project, interleaved=False),
        )
    return lakes
