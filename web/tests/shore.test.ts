import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dayOf, type Film, makeFilm, momentAt } from "../src/lib/film.ts";
import { areaAt, blend, contour, levelFor, makeShore } from "../src/lib/shore.ts";
import type { Lake, Observation, View } from "../src/lib/types.ts";

const data = new URL("../../data/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, data), "utf-8");
const lakes: Lake[] = JSON.parse(read("summary.json"));

function film(slug: string): Film | null {
  const [, ...lines] = read(`observations/${slug}.csv`).trim().split("\n");
  const observations = lines.map((line) => {
    const [date, status, area, uncertainty, confidence] = line.split(",");
    return {
      date,
      status,
      area: area === "" ? null : Number(area),
      uncertainty: uncertainty === "" ? null : Number(uncertainty),
      confidence: confidence || null,
      scene: "",
    } as Observation;
  });
  const views = JSON.parse(read(`views/${slug}.json`)) as Record<string, View>;
  return makeFilm(lakes.find((l) => l.slug === slug)!, observations, Object.keys(views).sort().map((y) => views[y]));
}

const size = (rings: number[][]) => {
  let sum = 0;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) sum += r[j] * r[i + 1] - r[i] * r[j + 1];
  }
  return Math.abs(sum / 2);
};

test("a square keeps its size, and the drawn shore covers the area asked for", () => {
  const shore = makeShore(["M100 100L300 100L300 300L100 300Z"])!;
  assert.equal(shore.areas[0], 40000);
  const field = blend(shore, 1, new Float32Array(shore.w * shore.h));
  assert.ok(Math.abs(areaAt(field, shore.cell, 0) - 40000) < 1200);
  for (const wanted of [10000, 25000, 40000, 46000]) {
    const rings = contour(field, shore, levelFor(field, shore.cell, wanted));
    assert.equal(rings.length, 1);
    assert.ok(Math.abs(size(rings) / wanted - 1) < 0.05, `${size(rings)} for ${wanted}`);
  }
});

test("no water draws no shore", () => {
  assert.equal(makeShore(["", ""]), null);
});

test("every real lake can be drawn at all of its measured areas", () => {
  let drawn = 0;
  for (const { slug } of lakes) {
    const f = film(slug);
    if (!f) continue;
    drawn++;
    const shore = makeShore(f.paths)!;
    const field = new Float32Array(shore.w * shore.h);
    const unit = (1000 / f.kmWide) ** 2;
    for (const [day] of f.stops.filter((_, i) => i % 6 === 0)) {
      const { area, sure } = momentAt(f, day);
      assert.equal(sure, 1);
      blend(shore, 0.5, field);
      const rings = contour(field, shore, levelFor(field, shore.cell, area * unit));
      const got = size(rings) / unit;
      assert.ok(Math.abs(got - area) < 0.06 * area + 0.004, `${slug}: drew ${got}, measured ${area}`);
    }
  }
  assert.equal(drawn, 18); // Shisper and Passu have no trusted water in these two years
});

test("one odd reading cannot make a lake jump, and long gaps are not trusted", () => {
  const f = { stops: [[0, 1], [10, 1], [100, 2]] } as unknown as Film;
  assert.equal(momentAt(f, 5).sure, 1);
  assert.equal(momentAt(f, 55).sure, 0);
  assert.equal(momentAt(f, 55).area, 1.5);
  const zhagi = film("zhagi-chhat")!; // cloud shadow on 31 July 2026
  assert.ok(momentAt(zhagi, dayOf("2026-07-31")).area < 0.7);
});
