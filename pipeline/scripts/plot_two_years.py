"""Plot two years of measured area for every lake (docs/images/two_years.png)."""

import csv
import json
from datetime import date
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
SERIES = ROOT / "docs/results/two_year"
INK, MUTED, GRID = "#1f2933", "#66717d", "#e6e6e6"
NOTES = {"chatiboi": " (2025 includes glacier ice)"}
TRUSTED, LOW = "#1f5fa8", "#b3bcc6"


def panel(ax, name: str, rows: list[dict]) -> None:
    ok = [r for r in rows if r["status"] == "ok"]
    for wanted, colour, size, label in (
        (("low",), LOW, 9, "Low confidence"),
        (("high", "medium"), TRUSTED, 14, "Trusted (high or medium confidence)"),
    ):
        points = [r for r in ok if r["confidence"] in wanted]
        days = [date.fromisoformat(r["date"]) for r in points]
        areas = [float(r["area_km2"]) for r in points]
        ax.scatter(days, areas, s=size, color=colour, linewidths=0, label=label, zorder=3)
    for year in (2025, 2026):  # the compared season
        ax.axvspan(date(year, 8, 1), date(year, 10, 15), color="#f3f5f7", zorder=0)
    # The scale follows the trusted readings. Low ones above it are marked at the top edge.
    top = [float(r["area_km2"]) for r in ok if r["confidence"] != "low"]
    top = 1.35 * max(top or [float(r["area_km2"]) for r in ok] or [0.1]) or 0.1
    above = [date.fromisoformat(r["date"]) for r in ok if float(r["area_km2"]) > top]
    ax.scatter(above, [top * 0.985] * len(above), s=12, marker="^", color=LOW, linewidths=0,
               label="Low confidence, above the scale")  # fmt: skip
    ax.set_ylim(0, top)
    ax.set_xlim(date(2024, 12, 15), date(2027, 1, 10))
    ax.set_title(name, loc="left", fontsize=10, color=INK)
    ax.xaxis.set_major_locator(mdates.MonthLocator(bymonth=(1, 7)))
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%b\n%Y"))
    ax.yaxis.set_major_locator(plt.MaxNLocator(3))
    ax.tick_params(labelsize=8, colors=MUTED, length=0)
    ax.grid(axis="y", color=GRID, lw=0.7)
    ax.set_axisbelow(True)
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.spines["bottom"].set_color(GRID)


def main():
    features = json.loads((ROOT / "data/lakes.geojson").read_text(encoding="utf-8"))["features"]
    fig, axes = plt.subplots(5, 4, figsize=(14, 13.5), layout="constrained")
    for ax, feature in zip(axes.flat, features, strict=True):
        p = feature["properties"]
        with (SERIES / f"{p['slug']}.csv").open(encoding="utf-8") as file:
            note = NOTES.get(p["slug"], "")
            panel(ax, p["name"] + note, list(csv.DictReader(file)))
    handles = {}
    for ax in axes.flat:
        handles |= {t: h for h, t in zip(*ax.get_legend_handles_labels(), strict=True)}
    fig.suptitle(
        "Measured lake area in km², 2025 and 2026. Each lake has its own scale; "
        "shaded bands are 1 August to 15 October.",
        x=0.01, ha="left", fontsize=12, color=INK,
    )  # fmt: skip
    fig.legend(handles.values(), handles.keys(), loc="outside lower left", ncol=3, frameon=False)
    out = ROOT / "docs/images/two_years.png"
    fig.savefig(out, dpi=110)
    print(out.relative_to(ROOT))


if __name__ == "__main__":
    main()
