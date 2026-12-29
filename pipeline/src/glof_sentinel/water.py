"""Measure open lake area in one Sentinel-2 crop.

Each pixel gets a water probability from a small logistic model. Its inputs are the brightness of
six bands, three band ratios, and how dark the pixel is compared with the ground around the lake.
The model was fitted on 30 randomly drawn inventory lakes and four known ones by
pipeline/scripts/train_water.py, and its numbers are in water_model.json. See
docs/redesign-protocol.md for how it was chosen and tested.

In mountain shadow the model cannot tell water from dry ground, so possible water there counts as
hidden. See docs/shadow-protocol.md.
"""

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from rasterio.features import geometry_mask
from scipy import ndimage

from .lakes import Lake
from .sentinel2 import CLOUD_CLASSES, MIN_VISIBLE_PCT, MISSING_CLASSES, Crop, sky_hides
from .terrain import Terrain, scene_shadow

METHOD_VERSION = "s2-1.1"
PIXEL_M2 = 100

WATER_THRESHOLD = 0.3  # below 0.5 because lake edge pixels are part water
SURE, POSSIBLE = 0.65, 0.15  # the area between these feeds the uncertainty
BAND_SMOOTHING = 3  # median filter width in pixels
PROBABILITY_SMOOTHING = 0.7  # Gaussian sigma in pixels
MIN_LAKE_PIXELS = 30  # smaller bodies are reported as no lake
SNOWY_PCT = 40
SHADOW_TOLERANCE = 3  # degrees; also treat ground this close to mountain shadow as shaded
MAX_SHADED_SHARE = 0.25  # a lake with more of it in mountain shadow is hidden, not measured
WIDE_SHADOW_PCT = 25  # a cloud shadow label covering more land than this is believed

# Scene classification labels. Class 11 (snow/ice) is not masked: it often covers real lake water.
SCL_CLOUD_SHADOW = 3  # often painted over dark lakes by mistake
SCL_WATER = 6

_MODEL = json.loads(Path(__file__).with_name("water_model.json").read_text("utf-8"))


@dataclass
class Measurement:
    status: str  # ok, cloudy, shaded (by mountains) or frozen
    visible_pct: (
        float  # of the search area, without cloud, missing pixels or possible water in shadow
    )
    snow_pct: float  # snow or ice, of the visible search area
    area_m2: float | None = None
    uncertainty_m2: float | None = None
    ice_pct: float | None = None  # of the lake body
    confidence: str | None = None
    mask: np.ndarray | None = None


def ratio(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    # Offset-corrected reflectance can be slightly negative in deep shadow.
    a, b = np.maximum(a, 0), np.maximum(b, 0)
    return (a - b) / np.maximum(a + b, 0.01)


def missing(crop: Crop) -> np.ndarray:
    # A pixel is missing only if every band is. On very dark water some bands are stored as 0.
    return np.isin(crop.scl, MISSING_CLASSES) | np.isnan(crop.refl).all(axis=0)


def features(crop: Crop) -> np.ndarray:
    """Model inputs for every pixel, shape (rows, cols, 12)."""
    bands = np.stack([ndimage.median_filter(b, BAND_SMOOTHING) for b in np.nan_to_num(crop.refl)])
    blue, green, red, nir, swir1, swir2 = bands = np.maximum(bands, 0)
    clear = ~missing(crop) & ~np.isin(crop.scl, (SCL_CLOUD_SHADOW, *CLOUD_CLASSES))
    if clear.sum() <= 200:
        clear = np.ones_like(clear)
    # Brightness of the surrounding ground, so haze and low sun affect both sides of the ratio.
    nir_ratio = nir / max(np.percentile(nir[clear], 75), 0.05)
    swir_ratio = swir1 / max(np.percentile(swir1[clear], 75), 0.05)

    def log(x):
        return np.log(x + 0.01)

    layers = [log(b) for b in bands]
    layers += [ratio(green, nir), ratio(green, swir1), ratio(red, nir)]
    layers += [log(nir_ratio), log(swir_ratio), log(np.minimum(nir_ratio, swir_ratio))]
    return np.stack(layers, axis=-1).astype("float32")


def water_probability(crop: Crop, model: dict = _MODEL) -> np.ndarray:
    scaled = (features(crop) - np.array(model["mean"])) / np.array(model["scale"])
    score = scaled @ np.array(model["weights"]) + model["intercept"]
    return ndimage.gaussian_filter(1 / (1 + np.exp(-score)), PROBABILITY_SMOOTHING)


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


def believable_cloud_shadow(crop: Crop, inside: np.ndarray, probability: np.ndarray) -> np.ndarray:
    """Cloud shadow pixels, without those where the label was painted over a dark lake.

    The label is ignored on confident water, unless it also covers much of the land around the
    search area. A real cloud shadow does that; a mislabelled lake does not.
    """
    shadow = crop.scl == SCL_CLOUD_SHADOW
    around = ~inside & ~missing(crop)
    if around.any() and 100 * shadow[around].mean() > WIDE_SHADOW_PCT:
        return shadow
    return shadow & (probability <= WATER_THRESHOLD)


def mostly_sunlit(water: np.ndarray, shade: np.ndarray) -> np.ndarray:
    """Water bodies with only a small part in shadow. Cutting that part off would look like a
    shrinking lake each winter."""
    labels, _ = ndimage.label(water)
    sizes = np.maximum(np.bincount(labels.ravel()), 1)
    shaded = np.bincount(labels.ravel(), weights=shade.ravel())
    return water & (shaded / sizes <= MAX_SHADED_SHARE)[labels]


def measure(crop: Crop, lake: Lake, terrain: Terrain, model: dict = _MODEL) -> Measurement:
    if np.isnan(crop.refl).all():  # only the classification was downloaded, see read_crop
        return Measurement("cloudy", 100 - sky_hides(crop.scl, crop.affine, lake), 0.0)
    inside = ~geometry_mask([lake.extent], crop.scl.shape, crop.affine)
    probability = water_probability(crop, model)
    hidden_by_sky = missing(crop) | np.isin(crop.scl, CLOUD_CLASSES)
    hidden_by_sky |= believable_cloud_shadow(crop, inside, probability)
    skyline = scene_shadow(terrain, crop.acquired_at, crop.affine, crop.scl.shape)
    shade = skyline > -SHADOW_TOLERANCE
    shaded_lake_edge = mostly_sunlit((probability > WATER_THRESHOLD) & inside, shade) & shade
    # Water and dry ground look the same in mountain shadow, so other water there counts as hidden.
    hidden = hidden_by_sky | (shade & (probability > POSSIBLE) & ~shaded_lake_edge)
    seen = inside & ~hidden
    visible_pct = 100 * seen.sum() / inside.sum()
    if visible_pct < MIN_VISIBLE_PCT:
        without_cloud = 100 * (inside & ~hidden_by_sky).sum() / inside.sum()
        status = "cloudy" if without_cloud < MIN_VISIBLE_PCT else "shaded"
        return Measurement(status, visible_pct, 0.0)

    green = np.nan_to_num(crop.band("B03"))
    mndwi = ratio(green, np.nan_to_num(crop.band("B11")))
    water = probability > WATER_THRESHOLD
    icy = (mndwi > 0.4) & ((green > 0.35) | ~water)
    snow_pct = float(100 * (icy & seen).sum() / seen.sum())
    snowy = snow_pct > SNOWY_PCT

    def body(threshold):
        return drop_specks((probability > threshold) & seen)

    mask, possible = body(WATER_THRESHOLD), body(POSSIBLE)
    # Signs of thin cloud: a flat, bluish spectrum, or land where the scene classification says
    # water. These pixels stay visible but add to the uncertainty.
    blue, red, swir = (np.nan_to_num(crop.band(b)) for b in ("B02", "B04", "B11"))
    haze = (blue >= red) & (swir < green) & (mndwi < 0.4)
    doubt = seen & ~water & (haze | (crop.scl == SCL_WATER))
    hidden_error = (
        (inside & hidden) | doubt | (seen & shaded_lake_edge)
    ).sum() * PIXEL_M2  # any of it could be water
    if not mask.any():
        if snowy:  # the lake is probably under ice and snow
            return Measurement("frozen", visible_pct, snow_pct)
        # "No lake" is a real result, but only as good as the view of the search area.
        sure = visible_pct >= 95 and snow_pct <= 5 and not (possible | doubt).any()
        error = float(MIN_LAKE_PIXELS * PIXEL_M2 + hidden_error + possible.sum() * PIXEL_M2)
        confidence = "high" if sure else "low"
        return Measurement("ok", visible_pct, snow_pct, 0.0, error, 0.0, confidence, mask)

    area = float(mask.sum() * PIXEL_M2)
    outline_error = 5 * perimeter_m(mask)
    model_error = (possible.sum() - body(SURE).sum()) * PIXEL_M2 / 2
    error = float(np.sqrt(outline_error**2 + model_error**2 + hidden_error**2))
    ice_pct = float(100 * ((green > 0.25) & (mndwi > 0.6) & mask).sum() / mask.sum())
    # Snow around a lake often means that ice hides part of it.
    confidence = "low" if snowy else grade(visible_pct, ice_pct, error / area)
    return Measurement("ok", visible_pct, snow_pct, area, error, ice_pct, confidence, mask)
