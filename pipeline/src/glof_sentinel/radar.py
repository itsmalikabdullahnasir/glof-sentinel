"""Use Sentinel-1 radar as a second check on optical lake measurements.

Calm water is dark in VV. Wind makes it brighter, so water can be missed but is rarely invented
where a lake was already mapped. Radar is therefore used in one direction only: it can show that
water is still there, and never proves on its own that a lake has gone.

Each lake calibrates itself. For every viewing direction (relative orbit) the threshold is the
one that best matches clear optical outlines taken within three days, and a direction that never
matches well, for example because of mountain shadow, is not used.
"""

from dataclasses import dataclass
from datetime import datetime

import numpy as np
from rasterio.features import geometry_mask
from scipy import ndimage

from .lakes import Lake
from .sentinel1 import RadarCrop

METHOD_VERSION = "s1-0.1"
PIXEL_M2 = 100
SPECKLE_WINDOW = 5
THRESHOLDS_DB = (-13.0, -14.0, -15.0, -16.0)
PAIR_DAYS = 3
MIN_PAIRS = 3
MIN_OVERLAP = 0.70  # median IoU with optical outlines for a direction to be used
STILL_THERE = 0.70  # share of the mapped lake that must be dark on radar


@dataclass(frozen=True)
class OpticalOutline:
    acquired_at: datetime
    mask: np.ndarray


@dataclass(frozen=True)
class Direction:
    threshold_db: float
    overlap: float
    pairs: int

    @property
    def usable(self) -> bool:
        return self.pairs >= MIN_PAIRS and self.overlap >= MIN_OVERLAP


def smooth_db(vv: np.ndarray) -> np.ndarray:
    """Remove speckle and convert to dB. A median keeps lake edges sharp; a mean shrinks them."""
    valid = np.isfinite(vv)
    middle = ndimage.median_filter(np.where(valid, vv, np.inf), SPECKLE_WINDOW)
    coverage = ndimage.uniform_filter(valid.astype("float64"), SPECKLE_WINDOW)
    db = 10 * np.log10(np.maximum(middle, 1e-5))
    return np.where((coverage > 0.6) & np.isfinite(middle), db, np.nan)


def search_area(crop: RadarCrop, lake: Lake) -> np.ndarray:
    return ~geometry_mask([lake.extent], crop.vv.shape, crop.affine)


def overlap(a: np.ndarray, b: np.ndarray) -> float:
    union = (a | b).sum()
    return float((a & b).sum() / union) if union else 1.0


def nearest(outlines: list[OpticalOutline], when: datetime) -> OpticalOutline | None:
    close = [
        o for o in outlines if abs((o.acquired_at - when).total_seconds()) <= PAIR_DAYS * 86400
    ]
    return min(close, key=lambda o: abs(o.acquired_at - when), default=None)


def calibrate(
    crops: list[RadarCrop], outlines: list[OpticalOutline], lake: Lake
) -> dict[int, Direction]:
    """Choose a threshold for each viewing direction from clear optical outlines."""
    scores: dict[int, list[list[float]]] = {}
    for crop in crops:
        pair = nearest(outlines, crop.acquired_at)
        if pair is None or not pair.mask.any():
            continue
        inside, db = search_area(crop, lake), smooth_db(crop.vv)
        scores.setdefault(crop.orbit, []).append(
            [overlap((db < t) & inside, pair.mask) for t in THRESHOLDS_DB]
        )
    directions = {}
    for orbit, rows in scores.items():
        medians = np.median(rows, axis=0)
        best = int(np.argmax(medians))
        directions[orbit] = Direction(THRESHOLDS_DB[best], float(medians[best]), len(rows))
    return directions


def dark_share(crop: RadarCrop, lake_mask: np.ndarray, direction: Direction) -> float | None:
    """Share of a previously mapped lake that still looks like water, or None if not covered."""
    core = ndimage.binary_erosion(lake_mask, iterations=2)
    core = core if core.any() else lake_mask
    db = smooth_db(crop.vv)
    seen = core & np.isfinite(db)
    if not core.any() or seen.sum() < 0.9 * core.sum():
        return None
    return float((db[seen] < direction.threshold_db).mean())


def still_there(crop: RadarCrop, lake_mask: np.ndarray, direction: Direction) -> bool | None:
    """True if radar shows the mapped lake is still water, None if radar cannot tell."""
    if not direction.usable:
        return None
    share = dark_share(crop, lake_mask, direction)
    return True if share is not None and share >= STILL_THERE else None


def radar_area_m2(crop: RadarCrop, lake: Lake, direction: Direction) -> float | None:
    """Rough lake area from radar. Wind can make it far too small."""
    inside, db = search_area(crop, lake), smooth_db(crop.vv)
    if not direction.usable or not np.isfinite(db[inside]).all():
        return None
    return float(((db < direction.threshold_db) & inside).sum() * PIXEL_M2)
