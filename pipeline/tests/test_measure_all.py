import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from measure_all import compare, season  # noqa: E402


def row(date, area, confidence="high", status="ok"):
    return dict(
        date=date, area_km2=str(area), uncertainty_km2="0.01", confidence=confidence, status=status
    )


def test_season_uses_only_trusted_late_summer_readings():
    rows = [row("2025-08-01", 0.2), row("2025-10-15", 0.4), row("2025-09-01", 9, "low")]
    rows += [row("2025-07-31", 9), row("2025-10-16", 9), row("2026-09-01", 9)]
    n, area, error = season(rows, "2025")
    assert (n, round(area, 3), error) == (2, 0.3, 0.01)
    assert season(rows, "2024") is None


def test_change_must_exceed_both_uncertainties_and_have_enough_readings():
    assert compare((3, 0.2, 0.01), (3, 0.215, 0.01)) == "no clear change"
    assert compare((3, 0.2, 0.01), (3, 0.3, 0.01)) == "grew +50%"
    assert compare((3, 0.2, 0.01), (3, 0.1, 0.01)) == "shrank -50%"
    assert compare((2, 0.2, 0.01), (3, 0.3, 0.01)) == "too few readings"
    assert compare(None, (3, 0.3, 0.01)) == "too few readings"
