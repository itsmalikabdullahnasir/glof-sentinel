import sys
from datetime import UTC, date, datetime
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import weekly_update as weekly  # noqa: E402

TODAY = datetime.now(UTC).date()
OLD = "S2B_MSIL2A_20261220T055239_R048_T43SDA_20261220T085418"
REPROCESSED = "S2B_MSIL2A_20261220T055239_R048_T43SDA_20270301T101010"
OTHER = "S2C_MSIL2A_20261222T055239_R048_T43SDA_20261222T085418"


def row(scene, day="2026-12-20", version=weekly.METHOD_VERSION):
    return (day, "ok", "1.0", "0.1", "high", "100", "0", "0", scene, version)


def test_reprocessed_scene_counts_as_the_same_pass():
    assert weekly.pass_key(OLD) == weekly.pass_key(REPROCESSED) != weekly.pass_key(OTHER)


def test_scene_measured_with_an_older_method_is_measured_again():
    assert weekly.recorded([row(OLD, version="s2-0.1")]) == set()
    assert weekly.recorded([row(OLD)]) == {weekly.pass_key(OLD)}


def test_search_reaches_back_further_after_a_long_break():
    today = date(2026, 12, 29)
    assert weekly.search_start([row(OLD)], today) == date(2026, 11, 29)
    assert weekly.search_start([row(OLD, "2026-06-10")], today) == date(2026, 6, 3)


def test_rows_survive_saving_and_foreign_columns_are_refused(tmp_path):
    path = tmp_path / "x.csv"
    weekly.write_rows(path, [row(OTHER, "2026-12-22"), row(OLD)])
    assert weekly.read_rows(path) == [row(OLD), row(OTHER, "2026-12-22")]
    path.write_text("a,b\n1,2\n")
    with pytest.raises(ValueError):
        weekly.read_rows(path)


def test_quiet_archive_is_reported():
    today = date(2026, 12, 29)
    assert weekly.problems([], "2026-12-27", today) == []
    assert weekly.problems([], "2026-12-01", today) and weekly.problems([], "", today)


@pytest.fixture
def archive(monkeypatch):
    """Two lakes and two images, without any network."""
    items = [SimpleNamespace(id=OLD), SimpleNamespace(id=OTHER)]
    broken = set()

    def read(item, lake, skip_cloudy):
        if (lake.slug, item.id) in broken:
            raise OSError("no connection")
        return item

    lakes = {s: SimpleNamespace(slug=s) for s in ("a", "b")}
    monkeypatch.setattr(weekly, "load_lakes", lambda path: lakes)
    monkeypatch.setattr(weekly, "terrain_for", lambda lake: "terrain")
    monkeypatch.setattr(weekly, "find_items", lambda lake, period: list(items))
    monkeypatch.setattr(weekly, "read_crop", read)
    monkeypatch.setattr(weekly, "describe", lambda c, lake, t: row(c.id, TODAY.isoformat()))
    return SimpleNamespace(items=items, broken=broken)


def test_rerun_adds_nothing_even_after_reprocessing(archive, tmp_path):
    assert weekly.main(tmp_path) == 0
    first = (tmp_path / "a.csv").read_bytes()
    archive.items[0] = SimpleNamespace(id=REPROCESSED)
    assert weekly.main(tmp_path) == 0
    assert (tmp_path / "a.csv").read_bytes() == first
    assert len(weekly.read_rows(tmp_path / "a.csv")) == 2


def test_failed_image_is_reported_then_picked_up_next_time(archive, tmp_path):
    archive.broken.add(("a", OTHER))
    assert weekly.main(tmp_path) == 1
    assert len(weekly.read_rows(tmp_path / "a.csv")) == 1
    assert len(weekly.read_rows(tmp_path / "b.csv")) == 2
    archive.broken.clear()
    assert weekly.main(tmp_path) == 0
    assert len(weekly.read_rows(tmp_path / "a.csv")) == 2
