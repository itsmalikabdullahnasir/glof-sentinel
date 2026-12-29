from datetime import UTC, datetime

import numpy as np
import pytest
from affine import Affine

from glof_sentinel.terrain import (
    PASS_DELAY,
    PIXEL,
    Terrain,
    on_grid,
    shadow_margin,
    sun_position,
)


def test_sun_position_matches_the_satellite_record():
    """Angles stored with the Sentinel-2 scene of Shisper on 26 November 2022."""
    start = datetime(2022, 11, 26, 5, 51, 51, tzinfo=UTC)
    got = sun_position(start + PASS_DELAY, 74.5, 36.4)
    assert got == pytest.approx((90 - 58.704, 166.238), abs=1)


def wall() -> Terrain:
    """Flat ground with a 300 m wall along row 50, running east to west."""
    height = np.zeros((101, 101), "float32")
    height[50] = 300
    return Terrain(height, Affine(PIXEL, 0, 0, 0, -PIXEL, 0))


def test_shadow_falls_away_from_the_sun_and_has_the_right_length():
    shaded = shadow_margin(wall(), elevation=45, azimuth=180) > 0  # sun in the south
    assert shaded[41:50, 50].all()  # 300 m of shadow is 10 cells, to the north
    assert not shaded[:40, 50].any() and not shaded[51:, 50].any()


def test_a_higher_sun_shortens_the_shadow():
    low, high = ((shadow_margin(wall(), e, 180) > 0).sum() for e in (30, 60))
    assert low > 2 * high


def test_eastern_sun_throws_shadow_west():
    terrain = wall()
    terrain.height = terrain.height.T
    shaded = shadow_margin(terrain, 45, 90) > 0
    assert shaded[50, 45] and not shaded[50, 55]


def test_values_land_on_the_right_image_pixels():
    terrain = wall()
    values = np.arange(101 * 101, dtype="float32").reshape(101, 101)
    image = Affine(PIXEL, 0, 10 * PIXEL, 0, -PIXEL, -20 * PIXEL)
    np.testing.assert_allclose(on_grid(terrain, values, image, (5, 5)), values[20:25, 10:15])


def test_terrain_survives_saving(tmp_path):
    terrain = wall()
    terrain.save(tmp_path / "t.npz")
    back = Terrain.load(tmp_path / "t.npz")
    np.testing.assert_allclose(back.height, terrain.height)
    assert back.affine == terrain.affine
