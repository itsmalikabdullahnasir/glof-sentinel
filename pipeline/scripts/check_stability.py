"""Check that lakes known to be steady also measure steady, on scenes not used for tuning.

Reads output/<slug>_series.csv for 2025 and 2026. Pass marks, set before the first run, for
high and medium confidence scenes from July to October:
  1. at least 90% are within 15% of that lake's own median, and
  2. for Karambar, the median is within 15% of the 2020 inventory area (2.654 km²).
"""

import csv
import statistics
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
KARAMBAR_KM2 = 2.654


def main():
    print("| Lake | Scenes used | Median km² | Range km² | Within 15% of median | Result |")
    print("|---|---|---|---|---|---|")
    counts = {}
    for slug in ("karambar", "attabad"):
        with (ROOT / "output" / f"{slug}_series.csv").open(encoding="utf-8") as file:
            rows = [r for r in csv.DictReader(file) if r["date"] >= "2025"]
        counts[slug] = Counter((r["status"], r["confidence"]) for r in rows)
        areas = [
            float(r["area_km2"])
            for r in rows
            if r["confidence"] in ("high", "medium") and "07" <= r["date"][5:7] <= "10"
        ]
        if not areas:
            print(f"| {slug} | 0 | | | | no usable scene |")
            continue
        median = statistics.median(areas)
        steady = sum(abs(a - median) <= 0.15 * median for a in areas) / len(areas)
        passed = steady >= 0.9
        if slug == "karambar":
            passed &= abs(median - KARAMBAR_KM2) <= 0.15 * KARAMBAR_KM2
        print(
            f"| {slug} | {len(areas)} | {median:.3f} | {min(areas):.3f} to {max(areas):.3f} "
            f"| {100 * steady:.0f}% | {'pass' if passed else 'FAIL'} |"
        )
    print("\n| Lake | Status | Confidence | Scenes, all months |")
    print("|---|---|---|---|")
    for slug, counter in counts.items():
        for (status, confidence), n in sorted(counter.items()):
            print(f"| {slug} | {status} | {confidence or '-'} | {n} |")


if __name__ == "__main__":
    main()
