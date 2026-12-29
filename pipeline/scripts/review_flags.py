"""List changes worth a look, on this computer only: output/flags.csv, which git ignores.

Flags are private review items. Do not run this in the public GitHub job, whose logs are public.
"""

import csv
import json

from measure_lake import FIELDS
from weekly_update import ROOT, read_rows

from glof_sentinel.flags import Flag, find_flags, trusted_readings

OBSERVATIONS = ROOT / "data/observations"


def lake_flags(slug: str) -> list[Flag]:
    rows = [dict(zip(FIELDS, r, strict=True)) for r in read_rows(OBSERVATIONS / f"{slug}.csv")]
    return find_flags(trusted_readings(rows))


def main():
    features = json.loads((ROOT / "data/lakes.geojson").read_text(encoding="utf-8"))["features"]
    lines = []
    for p in (f["properties"] for f in features):
        for f in lake_flags(p["slug"]):
            now = f"{f.reading.area:.3f}"
            lines.append((f.reading.day, p["name"], f.rule, f"{f.before_km2:.3f}", now,
                          f.reading.scene_id))  # fmt: skip
    out = ROOT / "output/flags.csv"
    out.parent.mkdir(exist_ok=True)
    with out.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(("date", "lake", "rule", "before_km2", "now_km2", "scene_id"))
        writer.writerows(sorted(lines, reverse=True))
    for line in sorted(lines, reverse=True):
        print(*line[:5])
    print(f"{len(lines)} flags written to {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
