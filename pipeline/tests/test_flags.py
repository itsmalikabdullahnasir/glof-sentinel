from datetime import date, timedelta

from glof_sentinel.flags import Reading, find_flags

START = date(2026, 7, 1)


def series(*areas, step=5):
    return [
        Reading(START + timedelta(days=step * i), f"scene{i}", a, 0.01) for i, a in enumerate(areas)
    ]


def test_steady_lake_and_single_jump_are_not_flagged():
    assert find_flags(series(0.20, 0.21, 0.20, 0.19, 0.20)) == []
    assert find_flags(series(0.20, 0.21, 0.48, 0.20, 0.20)) == []
    assert find_flags(series(0.20, 0.21, 0.02, 0.20, 0.20)) == []


def test_confirmed_growth_is_flagged_once_on_the_second_reading():
    (flag,) = find_flags(series(0.20, 0.20, 0.30, 0.31, 0.32, 0.33))
    assert (flag.rule, flag.reading.scene_id) == ("growth", "scene3")
    assert round(flag.change_km2, 2) == 0.11


def test_confirmed_drainage_and_new_lake_are_flagged():
    assert [f.rule for f in find_flags(series(0.35, 0.36, 0.10, 0.05))] == ["shrinkage"]
    assert [f.rule for f in find_flags(series(0, 0, 0.05, 0.08))] == ["growth"]


def test_change_within_uncertainty_or_across_a_long_gap_is_not_flagged():
    assert find_flags(series(0.03, 0.03, 0.045, 0.045)) == []
    assert find_flags(series(0.20, 0.20, 0.40, 0.40, step=40)) == []
