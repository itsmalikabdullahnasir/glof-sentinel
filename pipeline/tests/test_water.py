"""Synthetic scenes check the rules; two real Shisper crops guard against regressions."""

from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
from affine import Affine
from shapely.geometry import Point, box

from glof_sentinel.lakes import Lake, load_lakes
from glof_sentinel.sentinel2 import BANDS, Crop, newest_versions, one_per_pass, tile, to_reflectance
from glof_sentinel.terrain import Terrain
from glof_sentinel.water import measure as measure_with_terrain

HERE = Path(__file__).parent
ROOT = HERE.parents[1]
ROCK = {"B02": 0.18, "B03": 0.20, "B04": 0.22, "B08": 0.25, "B11": 0.30, "B12": 0.30}
WATER = {"B02": 0.10, "B03": 0.10, "B04": 0.07, "B08": 0.03, "B11": 0.01, "B12": 0.01}
SNOW = {"B02": 0.80, "B03": 0.80, "B04": 0.80, "B08": 0.75, "B11": 0.08, "B12": 0.06}
ICE = {"B02": 0.40, "B03": 0.40, "B04": 0.38, "B08": 0.30, "B11": 0.03, "B12": 0.03}

LAKE = Lake("test", Point(500, 500), box(100, 100, 900, 900))
GROUND = Affine(30, 0, -15_000, 0, -30, 16_000)
FLAT = Terrain(np.zeros((1000, 1000), "float32"), GROUND)
# The same scene at the bottom of a pit 3 km deep, so mountains shade all of it.
PIT = Terrain(np.full((1000, 1000), 3000, "float32"), GROUND)
PIT.height[490:545, 490:545] = 0


def measure(crop, lake, terrain=FLAT):
    return measure_with_terrain(crop, lake, terrain)


def scene(water=None, base=ROCK, fill=WATER, scl=5):
    refl = np.empty((len(BANDS), 100, 100), "float32")
    for i, band in enumerate(BANDS):
        refl[i] = base[band]
        if water:
            refl[i][water] = fill[band]
    classes = np.full((100, 100), scl, "uint8")
    return Crop(
        "T", datetime(2026, 1, 1, 5, 50, tzinfo=UTC), refl, classes, Affine(10, 0, 0, 0, -10, 1000)
    )


SQUARE = (slice(30, 70), slice(30, 70))  # 400 m x 400 m = 160,000 m²


def test_measures_a_clear_lake():
    m = measure(scene(SQUARE), LAKE)
    assert m.status == "ok" and m.confidence == "high"
    assert m.area_m2 == pytest.approx(160_000, rel=0.02)
    assert 0 < m.uncertainty_m2 < 0.1 * m.area_m2


def test_dry_basin_is_zero_not_missing():
    m = measure(scene(), LAKE)
    assert (m.status, m.area_m2, m.confidence) == ("ok", 0, "high")


def test_cloud_gives_no_area():
    m = measure(scene(SQUARE, scl=9), LAKE)
    assert m.status == "cloudy" and m.area_m2 is None


def test_scene_saved_without_reflectance_is_cloudy_and_keeps_its_visible_share():
    crop = scene(SQUARE)
    full = scene(SQUARE)
    full.scl[10:60] = crop.scl[10:60] = 9
    crop.refl[:] = np.nan
    m = measure(crop, LAKE)
    assert m.status == measure(full, LAKE).status == "cloudy"
    assert m.visible_pct == pytest.approx(measure(full, LAKE).visible_pct)


def test_partial_cloud_lowers_confidence_and_adds_uncertainty():
    crop = scene(SQUARE)
    crop.scl[30:45, 30:70] = 9
    m = measure(crop, LAKE)
    assert m.status == "ok" and m.confidence != "high"
    assert m.uncertainty_m2 > 2 * measure(scene(SQUARE), LAKE).uncertainty_m2


def test_snow_cover_is_frozen_with_no_area():
    m = measure(scene(base=SNOW), LAKE)
    assert m.status == "frozen" and m.area_m2 is None


def test_ice_filled_lake_is_low_confidence():
    assert measure(scene((slice(35, 60), slice(35, 60)), fill=ICE), LAKE).confidence == "low"


def test_water_outside_the_search_area_is_ignored():
    assert measure(scene((slice(0, 9), slice(0, 100))), LAKE).area_m2 == 0


def test_snow_ice_label_does_not_hide_the_lake():
    m = measure(scene(SQUARE, scl=11), LAKE)
    assert m.area_m2 == pytest.approx(160_000, rel=0.02)


def test_missing_pixels_count_as_hidden():
    crop = scene(SQUARE)
    crop.refl[:, :60] = np.nan
    assert measure(crop, LAKE).status == "cloudy"


def test_reflectance_offset_depends_on_processing_version():
    raw = np.array([0, 1000, 3000], "uint16")
    np.testing.assert_allclose(to_reflectance(raw, 3.0), [np.nan, 0.1, 0.3], atol=1e-6)
    np.testing.assert_allclose(to_reflectance(raw, 4.0), [np.nan, 0.0, 0.2], atol=1e-6)


def test_newest_processing_version_wins():
    def item(name, day, version):
        props = {"s2:mgrs_tile": "43SDA", "s2:processing_baseline": version}
        return SimpleNamespace(id=name, datetime=datetime(2022, 5, day), properties=props)

    kept = newest_versions(
        [item("new", 5, "05.10"), item("old", 5, "04.00"), item("b", 1, "04.00")]
    )
    assert [i.id for i in kept] == ["b", "new"]


def test_tile_is_read_from_old_and_new_archive_records():
    old = SimpleNamespace(properties={"s2:mgrs_tile": "43SDV"})
    new = SimpleNamespace(properties={"grid:code": "MGRS-43SDV"})
    assert tile(old) == tile(new) == "43SDV"


def test_one_tile_is_kept_per_pass_whatever_the_order():
    items = [
        SimpleNamespace(datetime=1, properties={"s2:mgrs_tile": name})
        for name in ("42SXF", "43SCV", "43SBV")
    ]
    assert [tile(i) for i in one_per_pass(items)] == ["43SBV"]
    assert [tile(i) for i in one_per_pass(items[::-1])] == ["43SBV"]


def test_crop_survives_saving(tmp_path):
    crop = scene(SQUARE)
    crop.refl[:, 0, 0] = np.nan
    crop.save(tmp_path / "c.npz")
    back = Crop.load(tmp_path / "c.npz")
    np.testing.assert_allclose(back.refl, crop.refl, atol=1e-4)
    assert back.acquired_at == crop.acquired_at and back.affine == crop.affine


@pytest.mark.parametrize(
    ("day", "area_km2", "confidence"), [("20220410", 0.233, "medium"), ("20220510", 0.217, "low")]
)
def test_real_shisper_crops(day, area_km2, confidence):
    """10 May is a known overestimate (published 0.09 km²), so it must stay low confidence."""
    lake = load_lakes(ROOT / "data/lakes.geojson")["shisper"]
    m = measure(Crop.load(HERE / f"data/shisper_{day}.npz"), lake)
    assert m.area_m2 / 1e6 == pytest.approx(area_km2, abs=0.005)
    assert m.confidence == confidence


def test_lake_split_by_ice_counts_both_parts():
    crop = scene(SQUARE)
    rock = np.array([ROCK[b] for b in BANDS], "float32")[:, None, None]
    crop.refl[:, 45:55, :] = rock
    assert measure(crop, LAKE).area_m2 == pytest.approx(120_000, rel=0.03)


def test_bare_lake_ice_never_looks_like_a_drained_lake():
    grey_ice = {"B02": 0.25, "B03": 0.25, "B04": 0.25, "B08": 0.25, "B11": 0.04, "B12": 0.03}
    m = measure(scene((slice(20, 80), slice(20, 80)), fill=grey_ice), LAKE)
    assert m.status == "frozen" or (m.area_m2 > 0 and m.confidence == "low")


def test_black_clear_water_is_measured():
    """Karambar, September 2020: every band sat at the 0.0001 floor, so NDWI was zero."""
    black = dict.fromkeys(BANDS, 0.0001)
    crop = scene(SQUARE, fill=black)
    crop.scl[SQUARE] = 6
    m = measure(crop, LAKE)
    assert m.area_m2 == pytest.approx(160_000, rel=0.02) and m.confidence == "high"


def test_dark_ground_in_mountain_shadow_is_not_trusted_as_water():
    crop = scene(SQUARE, fill=dict.fromkeys(BANDS, 0.0001))
    assert measure(crop, LAKE, FLAT).confidence == "high"
    m = measure(crop, LAKE, PIT)
    assert m.confidence == "low" and m.area_m2 == 0
    assert m.uncertainty_m2 >= 160_000  # a lake that size could be hidden there


def test_fully_shaded_scene_gives_no_area():
    m = measure(scene(base=dict.fromkeys(BANDS, 0.0001)), LAKE, PIT)
    assert m.status == "shaded" and m.area_m2 is None


@pytest.mark.parametrize(("shaded_columns", "expected"), [(8, 160_000), (30, 40_000)])
def test_shaded_lake_edge_is_kept_only_if_the_lake_is_mostly_sunlit(
    monkeypatch, shaded_columns, expected
):
    """Karambar lost a fifth of its area each November when its shaded edge was cut off."""
    shade = np.full((100, 100), -30.0)
    shade[:, 70 - shaded_columns :] = 10
    monkeypatch.setattr("glof_sentinel.water.scene_shadow", lambda *_: shade)
    m = measure(scene(SQUARE), LAKE)
    assert m.area_m2 == pytest.approx(expected, rel=0.05)
    assert m.confidence == ("medium" if shaded_columns == 8 else "low")
    assert m.uncertainty_m2 >= shaded_columns * 40 * 100


def test_bright_ground_in_mountain_shadow_is_still_dry():
    assert measure(scene(), LAKE, PIT).area_m2 == 0


def test_wide_cloud_shadow_is_believed_even_where_the_ground_looks_like_water():
    """Shisper, 26 November 2022: a dim, empty valley was reported as a 0.72 km² lake."""
    crop = scene(SQUARE, fill=dict.fromkeys(BANDS, 0.0001))
    crop.scl[:] = 3
    assert measure(crop, LAKE).status == "cloudy"


def test_snowy_ground_does_not_make_an_open_lake_frozen():
    m = measure(scene(SQUARE, base=SNOW), LAKE)
    assert m.status == "ok" and m.confidence == "low"
    assert m.area_m2 == pytest.approx(160_000, rel=0.05)


def test_cloud_shadow_label_on_a_dark_lake_is_ignored():
    dark = {"B02": 0.02, "B03": 0.02, "B04": 0.01, "B08": 0.01, "B11": 0.005, "B12": 0.005}
    crop = scene(SQUARE, fill=dark)
    crop.scl[SQUARE] = 3
    m = measure(crop, LAKE)
    assert m.area_m2 == pytest.approx(160_000, rel=0.03) and m.confidence == "high"


def test_cloud_shadow_on_dry_ground_stays_hidden():
    crop = scene()
    crop.scl[SQUARE] = 3
    m = measure(crop, LAKE)
    assert m.area_m2 == 0 and m.confidence == "low"


def test_bands_stored_as_zero_on_dark_water_are_not_missing():
    crop = scene(SQUARE)
    crop.scl[SQUARE] = 6
    crop.refl[(BANDS.index("B08"), *SQUARE)] = np.nan
    m = measure(crop, LAKE)
    assert m.area_m2 == pytest.approx(160_000, rel=0.02) and m.visible_pct > 99


@pytest.mark.parametrize("scl", [6, 7])
def test_unmasked_thin_cloud_over_a_lake_is_not_trusted(scl):
    """Karambar, 20 July 2026: thin cloud hid a quarter of the lake at high confidence."""
    haze = {"B02": 0.09, "B03": 0.088, "B04": 0.085, "B08": 0.087, "B11": 0.08, "B12": 0.07}
    crop = scene(SQUARE)
    for i, band in enumerate(BANDS):
        crop.refl[i, 30:45, 30:70] = haze[band]
    crop.scl[30:45, 30:70] = scl
    m = measure(crop, LAKE)
    assert m.confidence == "low"
    assert m.area_m2 + m.uncertainty_m2 >= 155_000
