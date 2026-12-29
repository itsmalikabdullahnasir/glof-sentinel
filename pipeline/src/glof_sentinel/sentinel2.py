"""Find Sentinel-2 L2A scenes and read small crops from Microsoft Planetary Computer."""

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import numpy as np
import planetary_computer
import pystac_client
import rasterio
from affine import Affine
from rasterio.enums import Resampling
from rasterio.vrt import WarpedVRT
from rasterio.windows import from_bounds

from .lakes import UTM, Lake

STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"
# Without these, GDAL lists the remote folder and looks for side files on every open.
GDAL_OPTIONS = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "GDAL_HTTP_MULTIPLEX": "YES",
    "GDAL_HTTP_MAX_RETRY": 3,
    "GDAL_HTTP_RETRY_DELAY": 1,
}
BANDS = ("B02", "B03", "B04", "B08", "B11", "B12")


@dataclass
class Crop:
    """Reflectance (bands, rows, cols) at 10 m, with the SCL class of each pixel."""

    scene_id: str
    acquired_at: datetime
    refl: np.ndarray  # NaN where there is no data
    scl: np.ndarray
    affine: Affine

    def band(self, name: str) -> np.ndarray:
        return self.refl[BANDS.index(name)]

    def save(self, path: Path) -> None:
        # Reflectance is stored as integers of 1/10000, with -32768 for no data.
        packed = np.where(np.isnan(self.refl), -32768, np.round(self.refl * 10000))
        # Write under another suffix, so a half-written file never matches *.npz.
        partial = path.with_suffix(".part")
        arrays = {
            "refl": packed.clip(-32768, 32767).astype("int16"),
            "scl": self.scl,
            "affine": np.array(self.affine[:6]),
            "scene_id": self.scene_id,
            "acquired_at": self.acquired_at.isoformat(),
        }
        with partial.open("wb") as file:
            np.savez_compressed(file, **arrays)
        partial.replace(path)

    @classmethod
    def load(cls, path: Path) -> "Crop":
        with np.load(path) as z:
            refl = z["refl"].astype("float32")
            refl[refl == -32768] = np.nan
            return cls(
                str(z["scene_id"]), datetime.fromisoformat(str(z["acquired_at"])),
                refl / 10000, z["scl"], Affine(*z["affine"]),
            )  # fmt: skip


def baseline(item) -> float:
    return float(item.properties["s2:processing_baseline"])


def newest_versions(items) -> list:
    """Keep one item per acquisition: the archive also holds older processing versions."""
    best = {}
    for item in items:
        key = (item.datetime, item.properties["s2:mgrs_tile"])
        rank = (baseline(item), item.properties.get("s2:generation_time", ""), item.id)
        if key not in best or rank > best[key][0]:
            best[key] = (rank, item)
    return sorted((item for _, item in best.values()), key=lambda i: i.datetime)


def search(lake: Lake, lon: float, lat: float, period: str, tile: str) -> list:
    client = pystac_client.Client.open(STAC)
    found = client.search(
        collections=["sentinel-2-l2a"],
        intersects={"type": "Point", "coordinates": [lon, lat]},
        datetime=period,
        query={"s2:mgrs_tile": {"eq": tile}},
    )
    return newest_versions(found.items())


def to_reflectance(raw: np.ndarray, processing_baseline: float) -> np.ndarray:
    """Convert stored numbers to reflectance. Zero means no data.

    Processing baseline 04.00 and later adds 1000 to every value.
    """
    offset = 1000 if processing_baseline >= 4 else 0
    return np.where(raw == 0, np.nan, (raw.astype("float32") - offset) / 10000)


def read_crop(item, lake: Lake) -> Crop:
    signed = planetary_computer.sign(item)
    bounds = lake.grid_bounds()
    shape = (round((bounds[3] - bounds[1]) / 10), round((bounds[2] - bounds[0]) / 10))

    affine = Affine(10, 0, bounds[0], 0, -10, bounds[3])

    def read(name):
        with rasterio.Env(**GDAL_OPTIONS), rasterio.open(signed.assets[name].href) as src:
            if src.crs.to_epsg() == UTM:
                window = from_bounds(*bounds, src.transform)
                return src.read(1, window=window, out_shape=shape, resampling=Resampling.nearest)
            # Lakes west of 72 degrees east are stored in the neighbouring UTM zone.
            grid = {"crs": UTM, "transform": affine, "height": shape[0], "width": shape[1]}
            with WarpedVRT(src, resampling=Resampling.nearest, **grid) as warped:
                return warped.read(1)

    refl = np.stack([to_reflectance(read(b), baseline(item)) for b in BANDS])
    return Crop(item.id, item.datetime, refl, read("SCL").astype("uint8"), affine)
