"""Find Sentinel-1 radar scenes (terrain-corrected RTC) and read small crops."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import numpy as np
import planetary_computer
import pystac_client
import rasterio
from affine import Affine
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.windows import from_bounds

from .lakes import UTM, Lake
from .sentinel2 import GDAL_OPTIONS, STAC


@dataclass
class RadarCrop:
    """Backscatter (gamma0, linear power) at 10 m. NaN where there is no data."""

    scene_id: str
    acquired_at: datetime
    orbit: int  # relative orbit: scenes from one orbit share the same viewing angle
    vv: np.ndarray
    vh: np.ndarray
    affine: Affine

    def save(self, path: Path) -> None:
        arrays = {
            "vv": self.vv.astype("float16"),
            "vh": self.vh.astype("float16"),
            "orbit": self.orbit,
            "affine": np.array(self.affine[:6]),
            "scene_id": self.scene_id,
            "acquired_at": self.acquired_at.isoformat(),
        }
        partial = path.with_suffix(".part")
        with partial.open("wb") as file:
            np.savez_compressed(file, **arrays)
        partial.replace(path)

    @classmethod
    def load(cls, path: Path) -> "RadarCrop":
        with np.load(path) as z:
            return cls(
                scene_id=str(z["scene_id"]),
                acquired_at=datetime.fromisoformat(str(z["acquired_at"])),
                orbit=int(z["orbit"]),
                vv=z["vv"].astype("float32"),
                vh=z["vh"].astype("float32"),
                affine=Affine(*z["affine"]),
            )


def search_passes(lake: Lake, period: str) -> list[list]:
    """Return one list of items per satellite pass: a lake can sit where two frames overlap."""
    to_wgs = Transformer.from_crs(UTM, 4326, always_xy=True)
    client = pystac_client.Client.open(STAC)
    found = client.search(
        collections=["sentinel-1-rtc"],
        bbox=to_wgs.transform_bounds(*lake.grid_bounds()),
        datetime=period,
    )
    passes = defaultdict(list)
    for item in found.items():
        if {"vv", "vh"} <= item.assets.keys():
            passes[(item.datetime.date(), item.properties["sat:relative_orbit"])].append(item)
    return [sorted(group, key=lambda i: i.id) for _, group in sorted(passes.items())]


def read_pass(items: list, lake: Lake) -> RadarCrop:
    bounds = lake.grid_bounds()
    shape = (round((bounds[3] - bounds[1]) / 10), round((bounds[2] - bounds[0]) / 10))

    def read(name):
        merged = np.full(shape, np.nan, "float32")
        for item in items:
            href = planetary_computer.sign(item).assets[name].href
            with rasterio.Env(**GDAL_OPTIONS), rasterio.open(href) as src:
                if src.crs.to_epsg() != UTM:
                    raise ValueError(f"{item.id} is not in EPSG:{UTM}")
                window = from_bounds(*bounds, src.transform)
                data = src.read(
                    1,
                    window=window,
                    out_shape=shape,
                    boundless=True,
                    fill_value=src.nodata or 0,
                    resampling=Resampling.nearest,
                )
            valid = (data > 0) & np.isnan(merged)
            merged[valid] = data[valid]
            if not np.isnan(merged).any():
                break
        return merged

    return RadarCrop(
        scene_id=items[0].id,
        acquired_at=items[0].datetime,
        orbit=items[0].properties["sat:relative_orbit"],
        vv=read("vv"),
        vh=read("vh"),
        affine=Affine(10, 0, bounds[0], 0, -10, bounds[3]),
    )
