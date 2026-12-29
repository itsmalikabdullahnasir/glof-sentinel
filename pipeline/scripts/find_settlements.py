"""List settlements along the valley below each lake (data/settlements.json).

The river's course is worked out from elevation data: from the lake, water runs to the lowest way
out of the surrounding terrain. A settlement is listed if it lies close to that course and not far
above it. This is not a flood zone: it says nothing about how far a flood would reach.
"""

import heapq
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import requests
from pyproj import Transformer

from glof_sentinel.lakes import UTM, load_lakes
from glof_sentinel.terrain import Terrain, fetch_terrain

ROOT = Path(__file__).resolve().parents[2]
OVERPASS = "https://overpass-api.de/api/interpreter"
PIXEL, REACH = 90, 35_000  # metres
MAX_KM = 30  # distance along the river
NEAR_M, ABOVE_M = 1500, 200  # distance from the river, and height above it


def flow_course(terrain: Terrain, x: float, y: float) -> np.ndarray:
    """Cells (row, col) that water passes from (x, y) to the edge of the terrain.

    Starting at the edge and always continuing from the lowest cell reached so far gives every
    cell its way out, across hollows and noise in the elevation data.
    """
    height = terrain.height
    rows, cols = height.shape
    way_out = np.full((rows, cols, 2), -1)
    seen = np.zeros((rows, cols), bool)
    queue = []
    for r in range(rows):
        for c in range(cols) if r in (0, rows - 1) else (0, cols - 1):
            seen[r, c] = True
            heapq.heappush(queue, (float(height[r, c]), r, c))
    while queue:
        level, r, c = heapq.heappop(queue)
        for i in range(max(r - 1, 0), min(r + 2, rows)):
            for j in range(max(c - 1, 0), min(c + 2, cols)):
                if not seen[i, j]:
                    seen[i, j] = True
                    way_out[i, j] = r, c
                    heapq.heappush(queue, (max(level, float(height[i, j])), i, j))
    col, row = ~terrain.affine * (x, y)
    course = [(int(row), int(col))]
    while way_out[course[-1]][0] >= 0:
        course.append(tuple(way_out[course[-1]].tolist()))
    return np.array(course)


def below(lake, places: list[dict]) -> list[dict]:
    seed = lake.extent.centroid
    terrain = fetch_terrain(seed.buffer(1).bounds, reach=REACH, pixel=PIXEL)
    course = flow_course(terrain, seed.x, seed.y)
    steps = np.hypot(*np.diff(course, axis=0).T) * PIXEL
    along = np.concatenate([[0], np.cumsum(steps)])
    course, along = course[along <= MAX_KM * 1000], along[along <= MAX_KM * 1000]
    west, north = terrain.affine.c, terrain.affine.f
    xs, ys = west + (course[:, 1] + 0.5) * PIXEL, north - (course[:, 0] + 0.5) * PIXEL
    river = terrain.height[course[:, 0], course[:, 1]]
    found = []
    for place in places:
        gaps = np.hypot(xs - place["x"], ys - place["y"])
        k = int(gaps.argmin())
        if gaps[k] > NEAR_M or along[k] < 500:
            continue
        row, col = int((north - place["y"]) / PIXEL), int((place["x"] - west) / PIXEL)
        if terrain.height[row, col] - river[k] > ABOVE_M:
            continue
        found.append(
            {
                "name": place["name"],
                "osm_id": place["id"],
                "lon": place["lon"],
                "lat": place["lat"],
                "river_km": round(float(along[k]) / 1000, 1),
            }
        )
    return sorted(found, key=lambda p: p["river_km"])


def fetch_places() -> list[dict]:
    query = (
        "[out:json][timeout:60];"
        'node["place"~"^(city|town|village|hamlet)$"]["name"](34.4,70.9,37.1,77.2);out;'
    )
    reply = requests.post(
        OVERPASS, data={"data": query}, headers={"User-Agent": "glof-sentinel"}, timeout=90
    )
    reply.raise_for_status()
    project = Transformer.from_crs(4326, UTM, always_xy=True).transform
    places = []
    for e in reply.json()["elements"]:
        x, y = project(e["lon"], e["lat"])
        name = e["tags"].get("name:en") or e["tags"]["name"]
        places.append(dict(id=e["id"], name=name, lon=e["lon"], lat=e["lat"], x=x, y=y))
    return places


def main():
    lakes = load_lakes(ROOT / "data/lakes.geojson")
    places = fetch_places()
    print(len(places), "places")
    with ProcessPoolExecutor(5) as pool:
        lists = pool.map(below, lakes.values(), [places] * len(lakes))
        result = dict(zip(lakes, lists, strict=True))
    text = json.dumps(result, indent=1, ensure_ascii=False) + "\n"
    (ROOT / "data/settlements.json").write_text(text, encoding="utf-8", newline="\n")
    for slug, found in result.items():
        print(slug, [(p["name"], p["river_km"]) for p in found[:7]], len(found))


if __name__ == "__main__":
    main()
