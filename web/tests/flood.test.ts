import assert from "node:assert/strict";
import { test } from "node:test";
import { dryHomes, type Level, mayBuild, play, stars } from "../src/flood/rules.ts";
import { DIG, dryOut, fillPits, makeSim, pour, release, shape, standing, step, stepTime, WALL } from "../src/flood/sim.ts";

const n = 61, cell = 50;
/** A valley that falls to the south, with a floor nine cells wide. */
const valley = () => Float32Array.from({ length: n * n }, (_, k) => 500 - Math.floor(k / n) * 1.5 + Math.max(0, Math.abs((k % n) - 30) - 4) * 12);
const at = (i: number, j: number) => j * n + i;
const flow = (s: ReturnType<typeof makeSim>, seconds: number) => { const end = s.time + seconds; while (s.time < end) step(s, stepTime(s)); };

test("no water is lost or made", () => {
  const s = makeSim(valley(), n, cell);
  pour(s, at(30, 5), 400_000);
  flow(s, 3000);
  assert.ok(s.left > 0, "some must have left at the edge");
  const kept = (standing(s) + s.left) / s.poured;
  assert.ok(Math.abs(kept - 1) < 0.002, `${kept}`);
});
test("a level pond stays still", () => {
  const ground = Float32Array.from({ length: n * n }, (_, k) => { const [i, j] = [k % n, Math.floor(k / n)]; return i > 20 && i < 40 && j > 20 && j < 40 ? 0 : 30; });
  const s = makeSim(ground, n, cell);
  for (let k = 0; k < n * n; k++) if (!ground[k]) s.depth[k] = 5;
  flow(s, 600);
  for (let k = 0; k < n * n; k++) assert.ok(Math.abs(s.depth[k] - (ground[k] ? 0 : 5)) < 1e-3);
});
test("water runs down the valley, not up", () => {
  const s = makeSim(valley(), n, cell);
  pour(s, at(30, 30), 300_000);
  flow(s, 600);
  assert.ok(s.most[at(30, 40)] > 0.3);
  assert.equal(s.most[at(30, 20)], 0);
});
test("steady flow on an even slope is close to Manning's formula", () => {
  const s = makeSim(Float32Array.from({ length: n * n }, (_, k) => 200 - Math.floor(k / n) * 0.5 + (k % n < 2 || k % n > n - 3 || k < 4 * n ? 20 : 0)), n, cell); // 1 in 100, walled in
  for (let t = 0; t < 2600; t++) { const dt = stepTime(s); for (let i = 2; i < n - 2; i++) { s.depth[at(i, 6)] += (4 * dt) / cell; } step(s, dt); } // 4 m²/s
  const expected = ((4 * 0.05) / Math.sqrt(0.01)) ** 0.6; // depth from q = h^(5/3) * sqrt(slope) / n
  assert.ok(Math.abs(s.depth[at(30, 35)] / expected - 1) < 0.05, `${s.depth[at(30, 35)]} and ${expected}`);
});
test("a pit is filled until it has a way out, and slopes stay as they are", () => {
  const ground = valley();
  ground[at(30, 30)] -= 40;
  const filled = fillPits(ground, n);
  assert.ok(filled[at(30, 30)] >= filled[at(30, 31)]);
  assert.equal(filled[at(10, 30)], ground[at(10, 30)]);
});
test("a wall across the valley saves the home behind it", () => {
  const level: Level = { source: at(30, 6), volume: 250_000, lasts: 600, earth: 20, without: 0, hamlets: [{ at: at(30, 40), homes: 5 }] };
  const s = makeSim(valley(), n, cell);
  assert.equal(play(s, level), 0);
  for (let i = 24; i <= 36; i++) assert.ok(mayBuild(s, level, at(i, 25)) && shape(s, at(i, 25), 1));
  assert.equal(play(s, level), 5);
  assert.equal(mayBuild(s, level, at(30, 40)), false);
  assert.equal(mayBuild(s, level, level.source), false);
});
test("walls and channels can be taken back", () => {
  const s = makeSim(valley(), n, cell), k = at(30, 30), before = s.bed[k];
  shape(s, k, 1); assert.equal(s.bed[k], before + WALL);
  shape(s, k, -1); assert.equal(s.bed[k], before - DIG);
  shape(s, k, 0); assert.equal(s.bed[k], before);
  assert.equal(shape(s, 0, 1), false);
});
test("the lake lets out exactly its volume", () => {
  let sum = 0;
  for (let t = 0; t < 1200; t++) sum += release(6e6, 1200, t + 0.5);
  assert.ok(Math.abs(sum / 6e6 - 1) < 0.001);
});
test("the same plan gives the same result, and stars follow the homes", () => {
  const level: Level = { source: at(30, 6), volume: 250_000, lasts: 600, earth: 20, without: 0, hamlets: [{ at: at(30, 40), homes: 5 }, { at: at(12, 40), homes: 3 }] };
  const s = makeSim(valley(), n, cell);
  const first = play(s, level); const deepest = Math.max(...s.most);
  dryOut(s);
  assert.equal(play(s, level), first);
  assert.equal(Math.max(...s.most), deepest);
  assert.equal(dryHomes(s, level), 3);
  assert.deepEqual([stars(8, 3, 8), stars(6, 3, 8), stars(4, 3, 8), stars(3, 3, 8)], [3, 2, 1, 0]);
});
