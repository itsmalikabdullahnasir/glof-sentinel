"""Pick out changes that a person should look at. A flag is a private review item, not an alert.

A change is flagged only if two trusted readings in a row show it, compared with the median of the
trusted readings in the four weeks before them. One reading is never enough: cloud shadow can look
like water, and thin cloud can hide it.
"""

import statistics
from dataclasses import dataclass
from datetime import date, timedelta

WINDOW = timedelta(days=28)
GROWTH, SHRINKAGE = 0.25, 0.40  # share of the earlier area
NEW_LAKE_KM2 = 0.01  # smallest change that counts, which also covers a lake that was not there


@dataclass(frozen=True)
class Reading:
    day: date
    scene_id: str
    area: float  # km²
    uncertainty: float


@dataclass(frozen=True)
class Flag:
    reading: Reading  # the second of the two readings
    rule: str  # growth or shrinkage
    change_km2: float
    before_km2: float


def trusted_readings(rows: list[dict]) -> list[Reading]:
    return [
        Reading(
            date.fromisoformat(r["date"]),
            r["scene_id"],
            float(r["area_km2"]),
            float(r["uncertainty_km2"]),
        )
        for r in rows
        if r["status"] == "ok" and r["confidence"] in ("high", "medium")
    ]


def change(reading: Reading, before: list[Reading]) -> str | None:
    area = statistics.median(r.area for r in before)
    error = statistics.median(r.uncertainty for r in before) + reading.uncertainty
    difference = reading.area - area
    if abs(difference) <= max(error, NEW_LAKE_KM2):
        return None
    if difference > GROWTH * area:
        return "growth"
    if -difference > SHRINKAGE * area:
        return "shrinkage"
    return None


def find_flags(readings: list[Reading]) -> list[Flag]:
    readings = sorted(readings, key=lambda r: (r.day, r.scene_id))
    flags = []
    for k in range(2, len(readings)):
        first, second = readings[k - 1], readings[k]
        before = [r for r in readings[: k - 1] if first.day - r.day <= WINDOW]
        if not before or second.day - first.day > WINDOW:
            continue
        rule = change(second, before)
        if not rule or rule != change(first, before):
            continue
        # One flag per episode, not one for every image while a lake keeps changing.
        if any(f.rule == rule and second.day - f.reading.day <= WINDOW for f in flags):
            continue
        area = statistics.median(r.area for r in before)
        flags.append(Flag(second, rule, second.area - area, area))
    return flags
