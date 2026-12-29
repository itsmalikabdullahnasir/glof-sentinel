"""Copy the lakes, saved observations and private flags to Supabase. Safe to rerun.

Needs SUPABASE_URL and SUPABASE_SECRET_KEY. Lakes are updated to match data/lakes.geojson. Other
rows already there are left alone, so a flag that has been reviewed stays reviewed.
Prints no flag details, because the GitHub job's log is public.
"""

import json
import os
import sys
from datetime import UTC, datetime
from pathlib import Path

import requests
from measure_lake import FIELDS
from review_flags import OBSERVATIONS, lake_flags
from weekly_update import read_rows

BATCH = 500
LAKES = Path(__file__).resolve().parents[2] / "data/lakes.geojson"


class Table:
    def __init__(self, url: str, key: str):
        self.base = url.rstrip("/") + "/rest/v1/"
        self.session = requests.Session()
        self.session.headers["apikey"] = key
        if key.count(".") == 2:  # older keys are tokens and must also be sent as one
            self.session.headers["Authorization"] = f"Bearer {key}"

    def call(self, method: str, path: str, **options):
        reply = self.session.request(method, self.base + path, timeout=60, **options)
        if not reply.ok:
            raise RuntimeError(f"{method} {path.split('?')[0]}: {reply.status_code} {reply.reason}")
        return reply.json() if reply.content else None

    def add_new(self, table: str, key: str, rows: list[dict]) -> int:
        """Insert rows, skipping those whose key exists. Returns how many were new."""
        prefer = {"Prefer": "resolution=ignore-duplicates,return=representation"}
        path, added = f"{table}?on_conflict={key}&select=id", 0
        for i in range(0, len(rows), BATCH):
            added += len(self.call("POST", path, json=rows[i : i + BATCH], headers=prefer))
        return added


def observation(lake_id: int, row: dict) -> dict:
    sensed = datetime.strptime(row["scene_id"].split("_")[2], "%Y%m%dT%H%M%S")

    def square_metres(name: str) -> float | None:
        return round(float(row[name]) * 1e6) if row[name] else None

    return {
        "lake_id": lake_id,
        "acquired_at": sensed.replace(tzinfo=UTC).isoformat(),
        "source": "S2",
        "scene_id": row["scene_id"],
        "method_version": row["method_version"],
        "status": row["status"],
        "area_m2": square_metres("area_km2"),
        "uncertainty_m2": square_metres("uncertainty_km2"),
        "visible_pct": float(row["visible_pct"]),
        "confidence": row["confidence"] or None,
    }


def lake_row(feature: dict) -> dict:
    p = feature["properties"]
    names = ("slug", "name", "region", "lake_type", "is_control", "extent_source")
    return {name: p[name] for name in names} | {
        "seed_point": {"type": "Point", "coordinates": [p["seed_lon"], p["seed_lat"]]},
        "max_extent": feature["geometry"],
    }


def sync_lakes(db: Table) -> dict[str, int]:
    """Add or update every lake. Returns the database id of each."""
    features = json.loads(LAKES.read_text(encoding="utf-8"))["features"]
    prefer = {"Prefer": "resolution=merge-duplicates,return=representation"}
    path = "lakes?on_conflict=slug&select=id,slug"
    lakes = db.call("POST", path, json=[lake_row(f) for f in features], headers=prefer)
    return {lake["slug"]: lake["id"] for lake in lakes}


def upload(db: Table) -> dict:
    ids = sync_lakes(db)
    counts = {"observations": 0, "flags": 0}
    for slug, lake_id in ids.items():
        rows = [dict(zip(FIELDS, r, strict=True)) for r in read_rows(OBSERVATIONS / f"{slug}.csv")]
        counts["observations"] += db.add_new(
            "observations",
            "lake_id,scene_id,method_version",
            [observation(lake_id, r) for r in rows],
        )
        versions = {r["scene_id"]: r["method_version"] for r in rows}
        flags = []
        for f in lake_flags(slug):
            scene = f.reading.scene_id
            (found,) = db.call(
                "GET",
                f"observations?select=id&lake_id=eq.{lake_id}&scene_id=eq.{scene}"
                f"&method_version=eq.{versions[scene]}",
            )
            value = round(f.change_km2 * 1e6)
            flags.append(
                dict(lake_id=lake_id, observation_id=found["id"], rule=f.rule, value=value)
            )
        if flags:
            counts["flags"] += db.add_new("flags", "observation_id,rule", flags)
    return counts


def main() -> int:
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SECRET_KEY")
    if not url or not key:
        print("No database is set up, so nothing was uploaded.")
        return 0
    db = Table(url, key)
    (run,) = db.call("POST", "pipeline_runs?select=id", json={},
                     headers={"Prefer": "return=representation"})  # fmt: skip
    result = {"status": "ok"}
    try:
        result["counts"] = upload(db)
        print("New observations:", result["counts"]["observations"])
    except Exception as error:  # noqa: BLE001  recorded in the database, then reported
        result = {"status": "failed", "error": str(error)[:500]}
        print(f"Upload failed: {error}", file=sys.stderr)
    result["finished_at"] = datetime.now(UTC).isoformat()
    db.call("PATCH", f"pipeline_runs?id=eq.{run['id']}", data=json.dumps(result),
            headers={"Content-Type": "application/json"})  # fmt: skip
    return result["status"] != "ok"


if __name__ == "__main__":
    sys.exit(main())
