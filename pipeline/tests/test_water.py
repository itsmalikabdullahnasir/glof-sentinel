"""Synthetic scenes check the rules; two real Shisper crops guard against regressions."""

from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
from affine import Affine
from shapely.geometry import Point, box

from glof_sentinel.lakes import Lake, load_lakes
from glof_sentinel.sentinel2 import BANDS, Crop, newest_versions, to_reflectance
from glof_sentinel.water import measure

HERE = Path(__file__).parent
ROOT = HERE.parents[1]
ROCK = {"B02": 0.18, "B03": 0.20, "B04": 0.22, "B08": 0.25, "B11": 0.30, "B12": 0.30}
WATER = {"B02": 0.10, "B03": 0.10, "B04": 0.07, "B08": 0.03, "B11": 0.01, "B12": 0.01}
SNOW = {"B02": 0.80, "B03": 0.80, "B04": 0.80, "B08": 0.75, "B11": 0.08, "B12": 0.06}
ICE = {"B02": 0.40, "B03": 0.40, "B04": 0.38, "B08": 0.30, "B11": 0.03, "B12": 0.03}

LAKE = Lake("test", Point(500, 500), box(100, 100, 900, 900))


def scene(water=None, base=ROCK, fill=WATER, scl=5):
    refl = np.empty((len(BANDS), 100, 100), "float32")
    for i, band in enumerate(BANDS):
        refl[i] = base[band]
        if water:
            refl[i][water] = fill[band]
    classes = np.full((100, 100), scl, "uint8")
    return Crop(
        "T", datetime(2026, 1, 1, tzinfo=UTC), refl, classes, Affine(10, 0, 0, 0, -10, 1000)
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


@pytest.mark.xfail(strict=True, reason="Known limit: black mountain shadow looks like deep water")
def test_dark_shadow_is_not_trusted_as_water():
    crop = scene(SQUARE, fill=dict.fromkeys(BANDS, 0.0001))
    crop.scl[SQUARE] = 2
    assert measure(crop, LAKE).confidence == "low"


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
