"""Measure open lake area in one Sentinel-2 crop.

Thresholds were chosen on Shisper Lake, December 2021 to June 2022. Version 0.2 also counts
split lakes and detects bare lake ice, after errors found in 2019. Version 0.3 adds very dark
water, after errors found on Karambar in 2020. Version 0.4 stops trusting pixels that may be
thin cloud or shadow. See docs/milestone-2.md and docs/milestone-3.md.
"""

from dataclasses import dataclass

import numpy as np
from rasterio.features import geometry_mask
from scipy import ndimage

from .lakes import Lake
from .sentinel2 import Crop

METHOD_VERSION = "s2-0.4"
PIXEL_M2 = 100

NDWI_THRESHOLD = 0.04
NDWI_SPREAD = 0.02  # the area change over +/- this threshold feeds the uncertainty
DARK_WATER_MAX = 0.04  # reflectance in green, NIR and SWIR
SMOOTHING = 5  # median filter width in pixels
MIN_LAKE_PIXELS = 30  # smaller bodies are reported as no lake
MIN_VISIBLE_PCT = 70
FROZEN_PCT = 40

# SCL: 0 no data, 1 defective, 3 cloud shadow, 8 and 9 cloud, 10 thin cirrus.
# Class 11 (snow/ice) is not masked: it often covers real lake water here.
HIDDEN_CLASSES = (0, 1, 3, 8, 9, 10)
SCL_SHADOW = 2
SCL_WATER = 6


@dataclass
class Measurement:
    status: str  # ok, cloudy or frozen
    visible_pct: float  # of the search area, without cloud, shadow or unclear pixels
    snow_pct: float  # snow or lake ice, of the visible search area
    area_m2: float | None = None
    uncertainty_m2: float | None = None
    ice_pct: float | None = None  # of the lake body
    confidence: str | None = None
    mask: np.ndarray | None = None


def ratio(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    # Offset-corrected reflectance can be slightly negative in deep shadow.
    a, b = np.maximum(a, 0), np.maximum(b, 0)
    return (a - b) / np.maximum(a + b, 0.01)


def drop_specks(water: np.ndarray) -> np.ndarray:
    """Keep every body above the minimum size: glacier ice can split one lake into parts."""
    labels, _ = ndimage.label(water)
    sizes = np.bincount(labels.ravel())
    sizes[0] = 0
    return (sizes >= MIN_LAKE_PIXELS)[labels]


def perimeter_m(mask: np.ndarray) -> float:
    """Outline length from pixel edges, scaled for the stair-step effect (pi/4)."""
    padded = np.pad(mask, 1).astype(int)
    edges = np.abs(np.diff(padded, axis=0)).sum() + np.abs(np.diff(padded, axis=1)).sum()
    return edges * 10 * np.pi / 4


def grade(visible_pct: float, ice_pct: float, relative_error: float) -> str:
    if visible_pct >= 95 and ice_pct <= 5 and relative_error <= 0.15:
        return "high"
    if visible_pct >= 80 and ice_pct <= 20 and relative_error <= 0.30:
        return "medium"
    return "low"


def measure(crop: Crop, lake: Lake) -> Measurement:
    inside = ~geometry_mask([lake.extent], crop.scl.shape, crop.affine)
    # A pixel is missing only if every band is. On very dark water some bands are stored as 0.
    missing = np.isnan(crop.refl).all(axis=0)
    hidden = np.isin(crop.scl, HIDDEN_CLASSES) | missing
    seen = inside & ~hidden
    visible_pct = 100 * seen.sum() / inside.sum()
    if visible_pct < MIN_VISIBLE_PCT:
        return Measurement("cloudy", visible_pct, 0.0)

    blue, green, red, nir, swir = (
        np.nan_to_num(crop.band(b)) for b in ("B02", "B03", "B04", "B08", "B11")
    )
    ndwi, mndwi = ratio(green, nir), ratio(green, swir)
    smooth = ndimage.median_filter(ndwi, SMOOTHING)
    # Clear, deep lakes reflect almost nothing, so their NDWI is 0/0 noise. Accept those pixels
    # when the scene classification also says water; darkness alone could be mountain shadow.
    dark = np.maximum(np.maximum(green, nir), swir) < DARK_WATER_MAX
    dark_water = dark & (crop.scl == SCL_WATER)
    # Snow and bare lake ice are both dark in SWIR. Bare ice is grey, so its NDWI is near zero.
    grey = (smooth <= NDWI_THRESHOLD) & ~dark_water
    frozen = (mndwi > 0.4) & ((green > 0.35) | grey)
    snow_pct = 100 * (frozen & seen).sum() / seen.sum()
    if snow_pct > FROZEN_PCT:
        return Measurement("frozen", visible_pct, snow_pct)

    def body(threshold):
        return drop_specks((((smooth > threshold) & (mndwi > 0)) | dark_water) & seen)

    mask = body(NDWI_THRESHOLD)
    # Thin cloud and deep shadow hide water without being masked. Signs of it: the scene
    # classification says water or shadow where the index says land, or a flat, bluish spectrum.
    haze = (blue >= red) & (swir < green) & (mndwi < 0.4)
    unclear = seen & ~mask & (np.isin(crop.scl, (SCL_SHADOW, SCL_WATER)) | haze)
    hidden |= unclear
    visible_pct = 100 * (inside & ~hidden).sum() / inside.sum()
    if visible_pct < MIN_VISIBLE_PCT:
        return Measurement("cloudy", visible_pct, snow_pct)

    if not mask.any():
        # "No lake" is a real result, but only as good as the view of the search area.
        confidence = "high" if visible_pct >= 95 and snow_pct <= 5 else "low"
        area, ice_pct = 0.0, 0.0
        error = float((MIN_LAKE_PIXELS + (inside & hidden).sum()) * PIXEL_M2)
        return Measurement(
            "ok", visible_pct, snow_pct, area, error, ice_pct, confidence, np.zeros_like(mask)
        )

    area = float(mask.sum() * PIXEL_M2)
    outline_error = 5 * perimeter_m(mask)
    low, high = body(NDWI_THRESHOLD + NDWI_SPREAD), body(NDWI_THRESHOLD - NDWI_SPREAD)
    threshold_error = (high.sum() - low.sum()) * PIXEL_M2 / 2
    hidden_error = (inside & hidden).sum() * PIXEL_M2  # any of it could be water
    error = float(np.sqrt(outline_error**2 + threshold_error**2 + hidden_error**2))
    ice = (green > 0.25) & (mndwi > 0.6)
    ice_pct = 100 * (ice & mask).sum() / mask.sum()
    confidence = grade(visible_pct, ice_pct, error / area)
    return Measurement("ok", visible_pct, snow_pct, area, error, ice_pct, confidence, mask)
