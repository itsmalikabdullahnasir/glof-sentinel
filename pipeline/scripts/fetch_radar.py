"""Download Sentinel-1 crops of one lake to data/raw/radar. Safe to stop and rerun.

Usage: python pipeline/scripts/fetch_radar.py karambar 2025-05-01/2026-12-29
"""

import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from glof_sentinel.lakes import load_lakes
from glof_sentinel.sentinel1 import read_pass, search_passes

ROOT = Path(__file__).resolve().parents[2]


def main(slug: str, period: str) -> int:
    lake = load_lakes(ROOT / "data/lakes.geojson")[slug]
    folder = ROOT / "data/raw/radar" / slug
    folder.mkdir(parents=True, exist_ok=True)
    passes = search_passes(lake, period)
    todo = [p for p in passes if not (folder / f"{p[0].id}.npz").exists()]
    print(f"{slug}: {len(passes)} passes, {len(todo)} to fetch", flush=True)

    def fetch(items):
        for attempt in range(3):
            try:
                read_pass(items, lake).save(folder / f"{items[0].id}.npz")
                return None
            except Exception as error:  # noqa: BLE001  network reads fail in many ways
                if attempt == 2:
                    return f"{items[0].id}: {error}"

    with ThreadPoolExecutor(16) as pool:
        failures = [f for f in pool.map(fetch, todo) if f]
    print(f"{slug}: done, {len(failures)} failed", *failures, sep="\n")
    return bool(failures)


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:3]))
