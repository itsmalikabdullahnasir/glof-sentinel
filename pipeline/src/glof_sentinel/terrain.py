"""Work out which ground is in mountain shadow from elevation data and the sun's position."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import planetary_computer
import pystac_client
import rasterio
from affine import Affine
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.vrt import WarpedVRT
from scipy import ndimage

from .lakes import UTM
from .sentinel2 import GDAL_OPTIONS, STAC

PIXEL = 30  # metres, the detail of the Copernicus elevation model
REACH = 12_000  # metres of terrain to load around a lake; low sun throws shadows this far
# Scene times mark the start of the satellite's pass. Over 742 scenes of this region it reached the
# lakes 6 to 13 minutes later, so the sun direction used here is within about 1 degree.
PASS_DELAY = timedelta(minutes=10)


@dataclass
class Terrain:
    height: np.ndarray  # metres above sea level
    affine: Affine

    def save(self, path: Path) -> None:
        partial = path.with_suffix(".part")
        with partial.open("wb") as file:
            np.savez_compressed(
                file, height=np.round(self.height, 1), affine=np.array(self.affine[:6])
            )
        partial.replace(path)

    @classmethod
    def load(cls, path: Path) -> "Terrain":
        with np.load(path) as z:
            return cls(z["height"].astype("float32"), Affine(*z["affine"]))


def fetch_terrain(bounds: tuple[float, float, float, float]) -> Terrain:
    """Read the Copernicus 30 m elevation model around UTM bounds."""
    west, south = (v // PIXEL * PIXEL - REACH for v in bounds[:2])
    east, north = (-(-v // PIXEL) * PIXEL + REACH for v in bounds[2:])
    affine = Affine(PIXEL, 0, west, 0, -PIXEL, north)
    shape = (round((north - south) / PIXEL), round((east - west) / PIXEL))
    to_wgs = Transformer.from_crs(UTM, 4326, always_xy=True)
    found = pystac_client.Client.open(STAC).search(
        collections=["cop-dem-glo-30"], bbox=to_wgs.transform_bounds(west, south, east, north)
    )
    height = np.full(shape, np.nan, "float32")
    grid = {"crs": UTM, "transform": affine, "height": shape[0], "width": shape[1]}
    for item in found.items():
        href = planetary_computer.sign(item).assets["data"].href
        with (
            rasterio.Env(**GDAL_OPTIONS),
            rasterio.open(href) as src,
            WarpedVRT(src, resampling=Resampling.bilinear, nodata=np.nan, **grid) as warped,
        ):
            part = warped.read(1)
        height = np.where(np.isnan(height), part, height)
    if np.isnan(height).any():  # hairline gaps where two source tiles meet
        gaps = np.isnan(height)
        if gaps.mean() > 0.01:
            raise ValueError(f"{gaps.mean():.0%} of the elevation data is missing")
        nearest = ndimage.distance_transform_edt(gaps, return_distances=False, return_indices=True)
        height = height[tuple(nearest)]
    return Terrain(height, affine)


def sun_position(when: datetime, lon: float, lat: float) -> tuple[float, float]:
    """Sun elevation and azimuth (clockwise from true north) in degrees, good to about 0.1°."""
    days = (when.timestamp() - 946_728_000) / 86400  # since noon on 1 January 2000
    anomaly = np.radians(357.529 + 0.98560028 * days)
    ecliptic = np.radians(
        280.459 + 0.98564736 * days + 1.915 * np.sin(anomaly) + 0.020 * np.sin(2 * anomaly)
    )
    tilt = np.radians(23.439 - 0.00000036 * days)
    declination = np.arcsin(np.sin(tilt) * np.sin(ecliptic))
    right_ascension = np.arctan2(np.cos(tilt) * np.sin(ecliptic), np.cos(ecliptic))
    hour = np.radians(280.46062 + 360.98564737 * days + lon) - right_ascension
    lat = np.radians(lat)
    up = np.sin(lat) * np.sin(declination) + np.cos(lat) * np.cos(declination) * np.cos(hour)
    east = -np.cos(declination) * np.sin(hour)
    north = np.cos(lat) * np.sin(declination) - np.sin(lat) * np.cos(declination) * np.cos(hour)
    return float(np.degrees(np.arcsin(up))), float(np.degrees(np.arctan2(east, north)) % 360)


def shadow_margin(terrain: Terrain, elevation: float, azimuth: float) -> np.ndarray:
    """How far each cell lies below the edge of the sunlight, in metres.

    Positive means shadow. Values near zero are uncertain, because the elevation model has errors.
    The azimuth is measured from grid north.
    """
    step = PIXEL
    angle = np.radians(azimuth)
    drop = step * np.tan(np.radians(elevation))  # the sun ray climbs this much per step
    d_row, d_col = -np.cos(angle), np.sin(angle)
    height = terrain.height
    highest = float(height.max())
    margin = np.full(height.shape, -np.inf, "float32")
    for i in range(1, int(REACH / step) + 1):
        if height.min() + i * drop > highest:
            break  # no terrain can reach the ray any more
        toward = ndimage.shift(
            height, (-i * d_row, -i * d_col), order=1, mode="constant", cval=-1e4, prefilter=False
        )
        np.maximum(margin, toward - i * drop - height, out=margin)
    return margin


def on_grid(terrain: Terrain, values: np.ndarray, affine: Affine, shape) -> np.ndarray:
    """Resample terrain values onto an image grid."""
    rows, cols = np.mgrid[: shape[0], : shape[1]] + 0.5
    x, y = affine.c + affine.a * cols, affine.f + affine.e * rows
    where = [
        (y - terrain.affine.f) / terrain.affine.e - 0.5,
        (x - terrain.affine.c) / terrain.affine.a - 0.5,
    ]
    return ndimage.map_coordinates(values, where, order=1, mode="nearest")


def scene_shadow(terrain: Terrain, when: datetime, affine: Affine, shape) -> np.ndarray:
    """Shadow margin in metres for every pixel of an image."""
    x, y = affine * (shape[1] / 2, shape[0] / 2)
    lon, lat = Transformer.from_crs(UTM, 4326, always_xy=True).transform(x, y)
    elevation, azimuth = sun_position(when + PASS_DELAY, lon, lat)
    # Grid north drifts from true north away from the zone's central meridian (75°E).
    azimuth -= (lon - 75) * np.sin(np.radians(lat))
    return on_grid(terrain, shadow_margin(terrain, elevation, azimuth), affine, shape)
