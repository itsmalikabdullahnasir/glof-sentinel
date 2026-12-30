import assert from "node:assert/strict";
import { test } from "node:test";
import { heightAt, hidden, openSky, readHeights, standAt } from "../src/land/grid.ts";

/** A valley floor with a 1 km wall along the north edge, on a square 10 km wide. */
function valley() {
  const n = 41;
  const rgba = new Uint8ClampedArray(n * n * 4);
  for (let j = 0; j < 10; j++) for (let i = 0; i < n; i++) [rgba[(j * n + i) * 4], rgba[(j * n + i) * 4 + 1]] = [10000 >> 8, 10000 & 255];
  return readHeights(rgba, n, 10);
}

test("heights use the same scale as distances", () => {
  assert.ok(Math.abs(heightAt(valley(), 0, -1) - 0.2) < 1e-6); // 1 km on a square where 10 km is 2
  assert.equal(heightAt(valley(), 0, 1), 0);
});
test("the wall hides what is behind it, and only that", () => {
  const land = valley();
  assert.equal(hidden(land, [0, 0.05, 0.9], [0, 0.05, -0.99]), true);
  assert.equal(hidden(land, [0, 0.05, 0.9], [0.5, 0.05, 0]), false);
});
test("the foot of a wall sees less sky than the open floor", () => {
  const land = valley();
  const sky = openSky(land);
  assert.ok(sky[10 * land.n + 20] < sky[35 * land.n + 20]);
});
test("the place to stand has a free view of the lake", () => {
  const land = valley();
  const { yaw, pitch, distance } = standAt(land, [0, 0, 0], [0, -1]);
  const eye: [number, number, number] = [Math.sin(yaw) * Math.cos(pitch) * distance, Math.sin(pitch) * distance, Math.cos(yaw) * Math.cos(pitch) * distance];
  assert.equal(hidden(land, eye, [0, 0.012, 0]), false);
  assert.ok(eye[2] > 0); // opposite the wall, so the wall is the backdrop
});
