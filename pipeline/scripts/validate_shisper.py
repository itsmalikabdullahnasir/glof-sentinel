"""Compare output/shisper_series.csv with the published areas.

For each published period this takes the most confident scene, then the clearest, then the
latest. For "no lake" periods it counts false detections instead.
"""

import csv
import statistics
from collections import Counter
from pathlib import Path

from series import read_series

ROOT = Path(__file__).resolve().parents[2]
RANK = {"high": 0, "medium": 1, "low": 2}


def read(path):
    with path.open(encoding="utf-8") as file:
        return list(csv.DictReader(file))


def main():
    series = [r for r in read_series("shisper") if r["status"] == "ok"]
    errors, empties = [], []
    print("| Use | Period | Published km² | Measured km² | Date | Confidence | Error |")
    print("|---|---|---|---|---|---|---|")
    for ref in read(ROOT / "data/validation/shisper_published.csv"):
        rows = [r for r in series if ref["start"] <= r["date"] <= ref["end"]]
        truth, period = float(ref["area_km2"]), f"{ref['start']} to {ref['end']}"
        if truth == 0:
            empties.append((ref, period, rows))
            continue
        if not rows:
            print(f"| {ref['use']} | {period} | {truth:.2f} | no usable scene | | | |")
            continue
        rows.sort(key=lambda r: r["date"], reverse=True)
        best = min(rows, key=lambda r: (RANK[r["confidence"]], -float(r["visible_pct"])))
        area = float(best["area_km2"])
        errors.append((ref["use"], truth, area - truth, best["confidence"]))
        print(
            f"| {ref['use']} | {period} | {truth:.2f} | {area:.2f} ± "
            f"{float(best['uncertainty_km2']):.2f} | {best['date']} | {best['confidence']} "
            f"| {100 * (area - truth) / truth:+.0f}% |"
        )
    print("\n| No-lake period | Usable scenes | False lakes | By confidence | Largest km² |")
    print("|---|---|---|---|---|")
    for _, period, rows in empties:
        false = [r for r in rows if float(r["area_km2"]) > 0]
        by = ", ".join(f"{k} {v}" for k, v in Counter(r["confidence"] for r in false).items())
        top = max((float(r["area_km2"]) for r in rows), default=0)
        print(f"| {period} | {len(rows)} | {len(false)} | {by or '-'} | {top:.3f} |")
    print()
    test = [e for e in errors if e[0] == "test"]
    for name, group in (
        ("full lake (0.25 km² or more)", [e for e in test if e[1] >= 0.25]),
        ("small or draining", [e for e in test if e[1] < 0.25]),
    ):
        if group:
            bias = statistics.mean(e[2] for e in group)
            mae = statistics.mean(abs(e[2]) for e in group)
            mape = statistics.mean(abs(e[2]) / e[1] for e in group)
            print(
                f"Test, {name}: n={len(group)}, bias {bias:+.3f} km², "
                f"mean error {mae:.3f} km² ({100 * mape:.0f}%)"
            )


if __name__ == "__main__":
    main()
