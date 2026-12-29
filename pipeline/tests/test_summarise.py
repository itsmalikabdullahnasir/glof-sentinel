import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from summarise import last_season, latest  # noqa: E402


def rows(*areas):
    return [
        dict(date=f"2026-07-{1 + 5 * i:02}", status="ok", confidence="high",
             area_km2=str(a), uncertainty_km2="0.01")
        for i, a in enumerate(areas)
    ]  # fmt: skip


def test_latest_passes_over_a_jump_until_a_second_reading_agrees():
    assert latest(rows(0.10, 0.10, 0.10))["date"] == "2026-07-11"
    assert latest(rows(0.10, 0.10, 0.24))["date"] == "2026-07-06"
    assert latest(rows(0.10, 0.10, 0.24, 0.23))["date"] == "2026-07-16"
    assert latest([]) is None


def test_season_is_compared_only_once_it_is_over():
    assert last_season("2026-10-01") == 2025
    assert last_season("2026-11-16") == 2026
