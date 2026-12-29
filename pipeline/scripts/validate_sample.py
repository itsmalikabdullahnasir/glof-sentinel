"""Run the locked method once on the 30 test lakes and write the score.

Refuses to run if a result already exists, because a second run would not be a fair test.
"""

import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fetch_terrain import terrain_for
from sample_score import lakes_in_split, sample_lake_data, score

from glof_sentinel.water import METHOD_VERSION, measure

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / f"docs/results/sample_test_{METHOD_VERSION}.md"


def run(job):
    slug, row = job
    data = sample_lake_data("test", slug, row)
    terrain = terrain_for(slug)
    found = [measure(c, data.lake, terrain) for c in data.crops]
    rows = [(m.area_m2, m.confidence) for m in found]
    return slug, data.area_m2, rows


def main() -> int:
    if OUT.exists():
        print(f"{OUT.name} exists; the test runs only once")
        return 1
    with ProcessPoolExecutor(8) as pool:
        done = list(pool.map(run, lakes_in_split("test").items()))
    table, passed = score({s: r for s, _, r in done}, {s: a for s, a, _ in done})
    lines = [f"# Test on 30 unseen lakes, method {METHOD_VERSION}", "", table, ""]
    lines += [f"**Overall: {'pass' if passed else 'FAIL'}**", ""]
    lines += ["| Lake | Inventory km² | Scenes | Trusted | Median km² | Error |"]
    lines += ["|---|---|---|---|---|---|"]
    for slug, area, rows in sorted(done, key=lambda d: d[1]):
        trusted = sorted(a for a, c in rows if c in ("high", "medium"))
        cells = "| - | - |"
        if trusted:
            middle = len(trusted) // 2
            median = (trusted[middle] + trusted[-middle - 1]) / 2
            cells = f"| {median / 1e6:.4f} | {100 * (median / area - 1):+.0f}% |"
        lines.append(f"| {slug} | {area / 1e6:.4f} | {len(rows)} | {len(trusted)} {cells}")
    OUT.write_text("\n".join(lines) + "\n", "utf-8", newline="\n")
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
