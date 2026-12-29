"""Plot the measured Shisper series against the published areas (docs/images)."""

import csv
from datetime import date
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from series import read_series

ROOT = Path(__file__).resolve().parents[2]
STYLE = {
    "high": ("#1f5fa8", "o", "High confidence"),
    "medium": ("#1f5fa8", "D", "Medium confidence"),
    "low": ("#9aa5b1", "o", "Low confidence"),
}


def read(path):
    with path.open(encoding="utf-8") as file:
        return list(csv.DictReader(file))


def main():
    rows = [r for r in read_series("shisper") if r["status"] == "ok"]
    fig, ax = plt.subplots(figsize=(11, 4.6))
    ax.axvspan(date(2021, 11, 20), date(2022, 7, 5), color="#f3ead7", zorder=0)
    ax.text(date(2022, 3, 13), 0.475, "tuning\nseason", ha="center", va="top", fontsize=8)
    for level, (colour, marker, label) in reversed(STYLE.items()):
        pts = [r for r in rows if r["confidence"] == level]
        ax.errorbar(
            [date.fromisoformat(r["date"]) for r in pts],
            [float(r["area_km2"]) for r in pts],
            yerr=[float(r["uncertainty_km2"]) for r in pts],
            fmt=marker, color=colour, ms=4, elinewidth=0.8, label=label,
            mfc="white" if level == "medium" else colour,
        )  # fmt: skip
    for i, ref in enumerate(read(ROOT / "data/validation/shisper_published.csv")):
        start, end = (date.fromisoformat(ref[k]) for k in ("start", "end"))
        area = float(ref["area_km2"])
        ax.plot([start, end], [area, area], color="#c4401c", lw=2.5, solid_capstyle="round",
                marker="_", ms=9, label="Published" if i == 0 else None, zorder=5)  # fmt: skip
    ax.set_ylim(-0.02, 0.48)
    ax.set_ylabel("Lake area (km²)")
    ax.set_title("Shisper Lake: measured and published area", loc="left", fontsize=12)
    ax.grid(axis="y", color="#e6e6e6", lw=0.7)
    ax.set_axisbelow(True)
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(frameon=False, fontsize=8, ncol=4, loc="upper center", bbox_to_anchor=(0.5, -0.1))
    out = ROOT / "docs/images/shisper_series.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=140, bbox_inches="tight")
    print(out.relative_to(ROOT))


if __name__ == "__main__":
    main()
