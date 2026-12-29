"""Find new Sentinel-2 images of every lake, measure them and add them to data/observations.

Usage: python pipeline/scripts/weekly_update.py [folder]

Run each week by .github/workflows/weekly.yml, and safe to run at any time: a satellite pass that
is already recorded is skipped, even if the archive has reprocessed it since. A failed image is
not recorded, so the next run tries it again. After saving what worked, the script exits with an
error if anything failed or if the archive has gone quiet, so that the problem gets noticed.

It records measurements only. Growth and shrinkage flags are private review items, and this
repository and its logs are public, so flags are not worked out here.
"""

import csv
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from fetch_crops import find_items, retry
from fetch_terrain import WINDOW_M
from measure_lake import FIELDS, describe

from glof_sentinel.lakes import load_lakes
from glof_sentinel.sentinel2 import read_crop
from glof_sentinel.terrain import Terrain, fetch_terrain
from glof_sentinel.water import METHOD_VERSION

ROOT = Path(__file__).resolve().parents[2]
TERRAIN = ROOT / "data/raw/terrain"
LOOK_BACK = timedelta(days=30)  # images can appear in the archive days or weeks late
OVERLAP = timedelta(days=7)  # after a longer break, start this long before the last record
QUIET = timedelta(days=14)  # the satellites pass every few days, so a longer gap is a fault


def pass_key(scene_id: str) -> str:
    """Satellite, product and sensing time. These stay the same when a scene is reprocessed."""
    return "_".join(scene_id.split("_")[:3])


def read_rows(path: Path) -> list[tuple]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as file:
        header, *rows = csv.reader(file)
    if header != FIELDS:
        raise ValueError(f"{path.name} has unexpected columns")
    return [tuple(r) for r in rows]


def write_rows(path: Path, rows: list[tuple]) -> None:
    partial = path.with_suffix(".part")
    with partial.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(FIELDS)
        writer.writerows(sorted(rows))
    partial.replace(path)


def recorded(rows: list[tuple]) -> set[str]:
    """Passes already measured with the current method."""
    scene, version = FIELDS.index("scene_id"), FIELDS.index("method_version")
    return {pass_key(r[scene]) for r in rows if r[version] == METHOD_VERSION}


def search_start(rows: list[tuple], today: date) -> date:
    usual = today - LOOK_BACK
    return min(usual, date.fromisoformat(max(r[0] for r in rows)) - OVERLAP) if rows else usual


def problems(failures: list[str], newest: str, today: date) -> list[str]:
    found = list(failures)
    if not newest or today - date.fromisoformat(newest) > QUIET:
        found.append(f"no image newer than {newest or 'ever'}: has the archive changed?")
    return found


def terrain_for(lake) -> Terrain:
    path = TERRAIN / f"{lake.slug}.npz"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        fetch_terrain(lake.grid_bounds(WINDOW_M)).save(path)
    return Terrain.load(path)


def main(folder: Path) -> int:
    started = datetime.now(UTC)
    today = started.date()
    lakes = load_lakes(ROOT / "data/lakes.geojson")
    folder.mkdir(parents=True, exist_ok=True)
    rows = {slug: read_rows(folder / f"{slug}.csv") for slug in lakes}
    failures = []

    def attempt(what: str, action, *args):
        try:
            return retry(action, *args)
        except Exception as error:  # noqa: BLE001  one bad image must not stop the rest
            failures.append(f"{what}: {type(error).__name__}")
            print(f"{what}: {error}", file=sys.stderr, flush=True)

    def prepare(slug: str):
        """Elevation data and the unrecorded images of one lake."""
        lake, known = lakes[slug], recorded(rows[slug])
        terrain = attempt(f"{slug} elevation", terrain_for, lake)
        period = f"{search_start(rows[slug], today)}/{today}"
        items = attempt(f"{slug} search", find_items, lake, period)
        if terrain is None or items is None:
            return []
        return [(slug, i, terrain) for i in items if pass_key(i.id) not in known]

    def measure(job):
        slug, item, terrain = job
        crop = attempt(item.id, lambda: read_crop(item, lakes[slug], skip_cloudy=True))
        return slug, crop and attempt(item.id, describe, crop, lakes[slug], terrain)

    with ThreadPoolExecutor(8) as pool:
        jobs = [job for found in pool.map(prepare, lakes) for job in found]
    print(f"{len(jobs)} new images", flush=True)
    added = dict.fromkeys(lakes, 0)
    with ThreadPoolExecutor(16) as pool:
        for slug, row in pool.map(measure, jobs):
            if row:
                rows[slug].append(row)
                added[slug] += 1
    for slug in lakes:
        if added[slug]:
            write_rows(folder / f"{slug}.csv", rows[slug])

    newest = max((r[0] for lake_rows in rows.values() for r in lake_rows), default="")
    found = problems(failures, newest, today)
    report = {
        "finished_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "method_version": METHOD_VERSION,
        "new_images": sum(added.values()),
        "newest_image": newest,
        "problems": found,
    }
    text = json.dumps(report, indent=1) + "\n"
    (folder / "last_run.json").write_text(text, encoding="utf-8", newline="\n")
    for slug, count in added.items():
        print(f"{slug}: {count} added, {len(rows[slug])} in total")
    print(text)
    return bool(found)


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data/observations"))
