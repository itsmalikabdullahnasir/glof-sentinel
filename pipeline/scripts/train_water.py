"""Fit the water model and score it on the design lakes, leaving whole lakes out.

Usage: python pipeline/scripts/train_water.py   (needs the "train" extra: scikit-learn)

Training data: autumn 2020 crops of the 30 design lakes with inventory outlines; Karambar,
Attabad and Borith with inventory outlines; and Shisper, both after the lake had gone
(July 2022 onwards, no water) and while it was full (outlines from the older index method).
The 30 test lakes are never read here.
"""

import json
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from fetch_terrain import terrain_for
from rasterio.features import geometry_mask
from sample_score import lakes_in_split, sample_lake_data, score
from scipy import ndimage
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from glof_sentinel.inventory import load_inventory
from glof_sentinel.lakes import Lake, load_lakes
from glof_sentinel.sentinel2 import Crop
from glof_sentinel.water import CLOUD_CLASSES, features, measure, missing

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / "pipeline/src/glof_sentinel/water_model.json"
KNOWN = {"karambar": 6007, "attabad": 5558, "borith": 5559}
FULL_SHISPER = ROOT / "data/validation/shisper_full_masks.npz"
PIXELS_PER_SCENE = 500
SCENES_PER_LAKE = 14
FOLDS = 10


@dataclass
class Example:
    crop: Crop
    truth: np.ndarray
    lake: Lake


def day(path: Path) -> str:
    return path.name.split("_")[2][:8]


def clear_enough(crop, lake, limit) -> bool:
    inside = ~geometry_mask([lake.extent], crop.scl.shape, crop.affine)
    bad = missing(crop) | np.isin(crop.scl, (3, *CLOUD_CLASSES))
    return bad[inside].mean() < limit


def known_examples() -> dict[str, list[Example]]:
    lakes = load_lakes(ROOT / "data/lakes.geojson")
    inventory = load_inventory(ROOT / "data/raw/HKH-PK.zip")[1]
    found = {}
    for slug, number in KNOWN.items():
        paths = sorted((ROOT / "data/raw/crops" / slug).glob("*.npz"))
        paths = [p for p in paths if "07" <= day(p)[4:6] <= "10"][::3]
        crops = [c for c in map(Crop.load, paths) if clear_enough(c, lakes[slug], 0.03)][:12]
        found[slug] = [
            Example(c, ~geometry_mask([inventory[number]], c.scl.shape, c.affine), lakes[slug])
            for c in crops
        ]
    lake = lakes["shisper"]
    paths = sorted((ROOT / "data/raw/crops/shisper").glob("*.npz"))
    gone = [p for p in paths if "20220715" <= day(p) <= "20240906" and "06" <= day(p)[4:6] <= "10"]
    gone = [c for c in map(Crop.load, gone) if clear_enough(c, lake, 0.3)][::2]
    found["shisper"] = [Example(c, np.zeros(c.scl.shape, bool), lake) for c in gone]
    with np.load(FULL_SHISPER) as masks:
        for path in (p for p in paths if day(p) in masks.files):
            found["shisper"].append(Example(Crop.load(path), masks[day(path)], lake))
    return found


def sample_pixels(examples: dict[str, list[Example]]):
    rng = np.random.default_rng(0)
    x, y, weight, group = [], [], [], []
    for slug, items in examples.items():
        full = [e for e in items if slug == "shisper" and e.truth.any()]
        for e in [i for i in items if i not in full][:SCENES_PER_LAKE] + full:
            inside = ~geometry_mask([e.lake.extent], e.crop.scl.shape, e.crop.affine)
            edge = ndimage.binary_dilation(e.truth) & ~ndimage.binary_erosion(e.truth)
            usable = ndimage.binary_dilation(inside, iterations=10) & ~edge & ~missing(e.crop)
            pixels = np.flatnonzero(usable & ~np.isin(e.crop.scl, CLOUD_CLASSES))
            if len(pixels) < 20:
                continue
            pixels = rng.choice(pixels, min(PIXELS_PER_SCENE, len(pixels)), replace=False)
            x.append(features(e.crop).reshape(-1, 12)[pixels])
            y.append(e.truth.ravel()[pixels])
            weight.append(np.full(len(pixels), 1 / len(pixels)))
            group += [slug] * len(pixels)
    x, y, weight, group = map(np.concatenate, (x, y, weight, [group]))
    for slug in np.unique(group):  # every lake counts equally
        weight[group == slug] /= weight[group == slug].sum()
    return x, y, weight * len(weight) / weight.sum(), group


def fit(x, y, weight) -> dict:
    scaler = StandardScaler().fit(x)
    model = LogisticRegression(max_iter=1000).fit(scaler.transform(x), y, weight)
    return {
        "mean": scaler.mean_.round(6).tolist(),
        "scale": scaler.scale_.round(6).tolist(),
        "weights": model.coef_[0].round(6).tolist(),
        "intercept": round(float(model.intercept_[0]), 6),
    }


def evaluate(job):
    crops, lake, model = job
    terrain = terrain_for(lake.slug)
    found = [measure(c, lake, terrain, model) for c in crops]
    return [(m.area_m2, m.confidence) for m in found]


def main():
    design = {s: sample_lake_data("design", s, r) for s, r in lakes_in_split("design").items()}
    examples = {s: [Example(c, d.truth, d.lake) for c in d.crops] for s, d in design.items()}
    examples |= known_examples()
    x, y, weight, group = sample_pixels(examples)
    print(f"{len(y)} pixels from {len(examples)} lakes")

    names = sorted(examples)
    fold = {slug: i % FOLDS for i, slug in enumerate(names)}
    folds = np.array([fold[g] for g in group])
    held_out = [fit(x[folds != k], y[folds != k], weight[folds != k]) for k in range(FOLDS)]
    jobs = [([e.crop for e in examples[s]], examples[s][0].lake, held_out[fold[s]]) for s in names]
    with ProcessPoolExecutor(8) as pool:
        results = dict(zip(names, pool.map(evaluate, jobs), strict=True))
    print("Design lakes, each scored by a model that never saw it:\n")
    print(score({s: results[s] for s in design}, {s: d.area_m2 for s, d in design.items()})[0])
    empty = [r for r, e in zip(results["shisper"], examples["shisper"], strict=True)
             if not e.truth.any() and r[0] is not None]  # fmt: skip
    trusted = [area for area, c in empty if c in ("high", "medium")]
    print(f"\nShisper without a lake: {len(empty)} scenes, {sum(a > 0 for a, _ in empty)} false, "
          f"{sum(a > 0 for a in trusted)} of {len(trusted)} trusted ones false")  # fmt: skip
    if "--save" in sys.argv:
        MODEL.write_text(json.dumps(fit(x, y, weight), indent=1) + "\n", "utf-8", newline="\n")
        print("saved", MODEL.name)


if __name__ == "__main__":
    main()
