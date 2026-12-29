"""Run the locked method once on winter images of the 30 test lakes and write the score.

Refuses to run if a result already exists, because a second run would not be a fair test.
Rules and pass marks are in docs/shadow-protocol.md.

Usage: python pipeline/scripts/validate_winter.py [design]
With "design" it scores the design images instead, prints the result and saves nothing.
"""

import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from sample_score import lakes_in_split, score
from validate_sample import run as run_autumn
from winter_score import TRUSTED, false_lakes, read_split, table

from glof_sentinel.water import METHOD_VERSION

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / f"docs/results/winter_test_{METHOD_VERSION}.md"
MIN_OLD_FALSE = 10  # with fewer, the test cannot show that anything was fixed


def main(split: str) -> int:
    if split == "test" and OUT.exists():
        print(f"{OUT.name} exists; the test runs only once")
        return 1
    readings = read_split(split)
    rows, old_false = table(readings)
    lines = [f"# Winter {split} images, method {METHOD_VERSION}", ""]
    lines += ["| Check | s2-1.0 | New method | Pass mark | Verdict |", "|---|---|---|---|---|"]
    lines += [f"| {n} | {o} | {r} | {m} | {'pass' if ok else 'FAIL'} |" for n, o, r, m, ok in rows]
    passed = all(ok for *_, ok in rows)
    if split == "test":
        with ProcessPoolExecutor(8) as pool:
            done = list(pool.map(run_autumn, lakes_in_split("test").items()))
        autumn, autumn_ok = score({s: r for s, _, r in done}, {s: a for s, a, _ in done})
        passed &= autumn_ok
        lines += ["", "Autumn 2020 images of the same lakes, already seen before:", "", autumn]
    verdict = "pass" if passed else "FAIL"
    if old_false < MIN_OLD_FALSE:
        verdict = "inconclusive, s2-1.0 made too few false lakes"
    lines += [
        "",
        f"**Overall: {verdict}**",
        "",
        "| Readings | s2-1.0 | New method |",
        "|---|---|---|",
    ]
    names = {"lake": "Lakes", "shady": "Dry sites, shady at midwinter", "any": "Other dry sites"}
    for kind, name in names.items():
        mine = [r for r in readings if r.kind == kind]
        counts = [Counter(getattr(r, m)[0] for r in mine) for m in ("old", "new")]
        for status in ("ok", "cloudy", "shaded", "frozen"):
            old, new = (c[status] for c in counts)
            lines.append(f"| {name}: {status} | {old} | {new} |")
    small = [
        sum(r.kind != "lake" and (getattr(r, m)[1] or 0) > r.true_m2 / 5 for r in readings)
        for m in ("old", "new")
    ]
    lines.append(f"| False lakes at any confidence | {small[0]} | {small[1]} |")
    for title, method in (("s2-1.0", "old"), (METHOD_VERSION, "new")):
        lines += ["", f"Trusted false lakes, {title}:", ""]
        lines += [
            f"- {r.place}, {r.scene[11:19]}: {getattr(r, method)[1] / 1e6:.3f} km²"
            for r in false_lakes(readings, method)
        ] or ["- none"]
    lines += ["", "Trusted lake readings:", "", "| Lake | Date | Inventory km² | s2-1.0 | New |"]
    lines += ["|---|---|---|---|---|"]
    for r in readings:
        if r.kind == "lake" and TRUSTED & {r.old[2], r.new[2]}:
            cells = [f"{a / 1e6:.3f} {c}" if s == "ok" else s for s, a, c in (r.old, r.new)]
            place = f"| {r.place} | {r.scene[11:19]} | {r.true_m2 / 1e6:.3f}"
            lines.append(f"{place} | {cells[0]} | {cells[1]} |")
    text = "\n".join(lines) + "\n"
    if split == "test":
        OUT.write_text(text, "utf-8", newline="\n")
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "test"))
