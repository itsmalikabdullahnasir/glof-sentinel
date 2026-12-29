"""Write data/summary.json, the figures the website shows for each lake."""

import json
from collections import Counter
from datetime import UTC, date, datetime, timedelta

from export_views import hand_drawn
from measure_all import compare, season, trusted
from measure_lake import FIELDS
from weekly_update import ROOT, read_rows

CONFIRM_WINDOW = timedelta(days=28)
JUMP = 0.25


def latest(rows: list[dict]) -> dict | None:
    """The newest trusted reading, passing over one that jumps and is not yet confirmed."""
    good = trusted(rows)
    for k in range(len(good) - 1, -1, -1):
        day, area = date.fromisoformat(good[k]["date"]), float(good[k]["area_km2"])
        before = [
            float(r["area_km2"])
            for r in good[:k]
            if day - date.fromisoformat(r["date"]) <= CONFIRM_WINDOW
        ]
        reference = sorted(before)[len(before) // 2] if before else area
        if k == 0 or abs(area - reference) <= max(JUMP * reference, 0.01):
            return reading(good[k])
        # A jump counts once the trusted reading before it shows the same.
        if abs(area - before[-1]) <= JUMP * area:
            return reading(good[k])
    return None


def reading(row: dict) -> dict:
    return {
        "date": row["date"],
        "area": float(row["area_km2"]),
        "uncertainty": float(row["uncertainty_km2"]),
        "confidence": row["confidence"],
    }


def last_season(today: str) -> int:
    return int(today[:4]) - (today <= f"{today[:4]}-11-15")


def summarise(properties: dict, today: str, hand: dict) -> dict:
    slug = properties["slug"]
    path = ROOT / f"data/observations/{slug}.csv"
    rows = [dict(zip(FIELDS, r, strict=True)) for r in read_rows(path)]
    year = last_season(today)
    seasons = {}
    for y in (year - 1, year):
        drawn = hand.get((slug, y))
        if drawn:  # stands in for readings known to be wrong
            p = drawn["properties"]
            seasons[y] = (3, p["area_km2"], p["uncertainty_km2"])
        else:
            seasons[y] = season(rows, str(y))
    names = ("readings", "area", "uncertainty")
    keep = ("slug", "name", "region", "lake_type", "is_control", "seed_lon", "seed_lat")
    return {
        **{k: properties[k] for k in keep},
        "suparco_id": properties.get("suparco_id"),
        "latest": latest(rows),
        "images": len(rows),
        "status": Counter(r["status"] for r in rows),
        "trusted": len(trusted(rows)),
        "seasons": {
            y: dict(zip(names, s, strict=True)) | {"by_hand": (slug, y) in hand} if s else None
            for y, s in seasons.items()
        },
        "change": compare(seasons[year - 1], seasons[year]),
    }


def main():
    features = json.loads((ROOT / "data/lakes.geojson").read_text(encoding="utf-8"))["features"]
    today, hand = datetime.now(UTC).date().isoformat(), hand_drawn()
    lakes = [summarise(f["properties"], today, hand) for f in features]
    text = json.dumps(lakes, indent=1) + "\n"
    (ROOT / "data/summary.json").write_text(text, encoding="utf-8", newline="\n")
    for lake in lakes:
        now = lake["latest"]
        print(lake["slug"], now and (now["date"], now["area"]), "|", lake["change"])


if __name__ == "__main__":
    main()
