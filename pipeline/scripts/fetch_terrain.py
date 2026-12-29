"""Download elevation data around every tracked and sampled lake to data/raw/terrain."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from glof_sentinel.lakes import load_lakes
from glof_sentinel.terrain import Terrain, fetch_terrain

ROOT = Path(__file__).resolve().parents[2]
FOLDER = ROOT / "data/raw/terrain"
WINDOW_M = 2000  # dry sites are looked for this far from each lake


def terrain_for(slug: str) -> Terrain:
    return Terrain.load(FOLDER / f"{slug}.npz")


def main():
    FOLDER.mkdir(parents=True, exist_ok=True)
    lakes = load_lakes(ROOT / "data/lakes.geojson")
    lakes |= load_lakes(ROOT / "data/validation/sample_lakes.geojson")
    todo = [k for s, k in lakes.items() if not (FOLDER / f"{s}.npz").exists()]
    print(f"{len(lakes)} lakes, {len(todo)} to fetch", flush=True)

    def fetch(lake):
        fetch_terrain(lake.grid_bounds(WINDOW_M)).save(FOLDER / f"{lake.slug}.npz")

    with ThreadPoolExecutor(12) as pool:
        list(pool.map(fetch, todo))


if __name__ == "__main__":
    main()
