from datetime import UTC, datetime, timedelta

import numpy as np
import pytest
from affine import Affine
from shapely.geometry import Point, box

from glof_sentinel.lakes import Lake
from glof_sentinel.radar import (
    Direction,
    OpticalOutline,
    calibrate,
    radar_area_m2,
    smooth_db,
    still_there,
)
from glof_sentinel.sentinel1 import RadarCrop

LAKE = Lake("test", Point(500, 500), box(100, 100, 900, 900))
START = datetime(2026, 7, 1, tzinfo=UTC)
WATER = np.zeros((100, 100), bool)
WATER[30:70, 30:70] = True
GOOD = Direction(-14.0, 0.9, 5)


def radar(water_db=-18.0, land_db=-9.0, day=0, orbit=27, seed=0):
    rng = np.random.default_rng(seed)
    db = np.where(WATER, water_db, land_db)
    vv = 10 ** (db / 10) * rng.gamma(4.4, 1 / 4.4, WATER.shape)  # speckle of a GRD product
    when = START + timedelta(days=day)
    return RadarCrop(f"R{day}", when, orbit, vv, vv, Affine(10, 0, 0, 0, -10, 1000))


def test_calm_lake_area_and_confirmation():
    assert radar_area_m2(radar(), LAKE, GOOD) == pytest.approx(160_000, rel=0.1)
    assert still_there(radar(), WATER, GOOD) is True


def test_wind_or_drained_lake_is_never_reported_as_gone():
    assert still_there(radar(water_db=-10), WATER, GOOD) is None


def test_missing_data_cannot_confirm():
    crop = radar()
    crop.vv[:, :50] = np.nan
    assert still_there(crop, WATER, GOOD) is None
    assert radar_area_m2(crop, LAKE, GOOD) is None


def test_calibration_keeps_good_directions_and_drops_bad_ones():
    outlines = [OpticalOutline(START + timedelta(days=d), WATER) for d in range(0, 60, 12)]
    good = [radar(day=d, orbit=27, seed=d) for d in range(0, 60, 12)]
    shadowed = [radar(water_db=-9, day=d, orbit=34, seed=d) for d in range(0, 60, 12)]
    found = calibrate(good + shadowed, outlines, LAKE)
    assert found[27].usable and found[27].pairs == 5
    assert not found[34].usable
    assert still_there(radar(orbit=34), WATER, found[34]) is None


def test_too_few_pairs_is_not_usable():
    outlines = [OpticalOutline(START, WATER)]
    assert not calibrate([radar()], outlines, LAKE)[27].usable


def test_smoothing_ignores_missing_pixels():
    vv = np.full((20, 20), 0.01)
    vv[5, 5] = np.nan
    assert smooth_db(vv)[5, 5] == pytest.approx(-20)
