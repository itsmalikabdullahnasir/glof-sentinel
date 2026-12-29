from datetime import UTC, datetime

import numpy as np
import pytest
from affine import Affine
from pyproj import Transformer
from scipy import ndimage

from glof_sentinel.terrain import (
    PASS_DELAY,
    PIXEL,
    Terrain,
    scene_shadow,
    skyline_above_sun,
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


def shaded(terrain, elevation, azimuth):
    return skyline_above_sun(terrain, elevation, azimuth, terrain.affine, terrain.height.shape) > 0


def test_shadow_falls_away_from_the_sun_and_has_the_right_length():
    shade = shaded(wall(), elevation=45, azimuth=180)  # sun in the south
    assert shade[41:50, 50].all()  # 300 m of shadow is 10 cells, to the north
    assert not shade[:40, 50].any() and not shade[51:, 50].any()


def test_a_higher_sun_shortens_the_shadow():
    low, high = (shaded(wall(), e, 180).sum() for e in (30, 60))
    assert low > 2 * high


def test_flat_ground_is_far_from_shadow():
    flat = Terrain(np.zeros((101, 101), "float32"), wall().affine)
    clear = skyline_above_sun(flat, 30, 180, flat.affine, (101, 80))[20:-20]
    np.testing.assert_allclose(clear, -30, atol=0.01)


def test_eastern_sun_throws_shadow_west():
    terrain = wall()
    terrain.height = terrain.height.T
    shade = shaded(terrain, 45, 90)
    assert shade[50, 45] and not shade[50, 55]


def test_shadow_lands_on_the_right_image_pixels():
    whole = shaded(wall(), 45, 180)
    image = Affine(PIXEL, 0, 10 * PIXEL, 0, -PIXEL, -35 * PIXEL)
    part = skyline_above_sun(wall(), 45, 180, image, (10, 5)) > 0
    np.testing.assert_array_equal(part, whole[35:45, 10:15])


def test_faster_scene_shadow_matches_the_direct_calculation():
    rng = np.random.default_rng(1)
    hills = ndimage.gaussian_filter(rng.normal(0, 1, (400, 400)), 8) * 12_000
    x, y = 480_000, 4_020_000
    terrain = Terrain(hills.astype("float32"), Affine(PIXEL, 0, x, 0, -PIXEL, y))
    image, shape = Affine(10, 0, x + 6000, 0, -10, y - 6000), (90, 80)
    when = datetime(2022, 12, 21, 5, 50, tzinfo=UTC)
    lon, lat = Transformer.from_crs(32643, 4326, always_xy=True).transform(x + 6400, y - 6450)
    sun_height, azimuth = sun_position(when + PASS_DELAY, lon, lat)
    azimuth -= (lon - 75) * np.sin(np.radians(lat))
    direct = skyline_above_sun(terrain, sun_height, azimuth, image, shape)
    fast = scene_shadow(terrain, when, image, shape)
    assert (direct > 0).any() and (direct < 0).any()
    assert np.median(np.abs(fast - direct)) < 0.5
    assert ((fast > 0) == (direct > 0)).mean() > 0.95


def test_terrain_survives_saving(tmp_path):
    terrain = wall()
    terrain.save(tmp_path / "t.npz")
    back = Terrain.load(tmp_path / "t.npz")
    np.testing.assert_allclose(back.height, terrain.height)
    assert back.affine == terrain.affine
