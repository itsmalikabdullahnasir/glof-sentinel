// Where does the water go? Runs every lake once and prints what a level could be made from.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { fillPits, makeSim, pour, release, step, stepTime, standing } from "../src/flood/sim.ts";
export function readPng(path) {
  const b = readFileSync(path); let p = 8, w = 0, type = 0; const parts = [];
  while (p < b.length) { const len = b.readUInt32BE(p), t = b.toString("latin1", p + 4, p + 8); if (t === "IHDR") { w = b.readUInt32BE(p + 8); type = b[p + 17]; } if (t === "IDAT") parts.push(b.subarray(p + 8, p + 8 + len)); p += 12 + len; }
  const c = type === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(parts)), row = w * c, out = new Uint8Array(w * w * c);
  for (let j = 0; j < w; j++) { const f = raw[j * (row + 1)]; for (let i = 0; i < row; i++) {
    const a = i >= c ? out[j * row + i - c] : 0, u = j ? out[(j - 1) * row + i] : 0, d = i >= c && j ? out[(j - 1) * row + i - c] : 0;
    let add = 0; if (f === 1) add = a; else if (f === 2) add = u; else if (f === 3) add = (a + u) >> 1; else if (f === 4) { const q = a + u - d, x = Math.abs(q - a), y = Math.abs(q - u), z = Math.abs(q - d); add = x <= y && x <= z ? a : y <= z ? u : d; }
    out[j * row + i] = raw[j * (row + 1) + 1 + i] + add; } }
  const up = new Float32Array(w * w); for (let k = 0; k < w * w; k++) up[k] = (out[k * c] * 256 + out[k * c + 1]) / 10; return { n: w, up };
}
if (process.argv[1].endsWith("flood-try.mjs")) {
  const land = JSON.parse(readFileSync("../data/land/land.json"));
  for (const [slug, l] of Object.entries(land)) {
    const { n, up } = readPng(`../data/land/${slug}.png`);
    const s = makeSim(fillPits(up, n), n, (l.km * 1000) / (n - 1)); const at = Math.round(l.spot[1] * (n - 1)) * n + Math.round(l.spot[0] * (n - 1));
    let steps = 0, volume = 6e6, lasts = 1200; const first = performance.now();
    while (s.time < 5400) { const dt = stepTime(s); pour(s, at, release(volume, lasts, s.time) * dt); step(s, dt); steps++; if (s.left > volume * 0.5) break; }
    const wet = s.most.reduce((a, d) => a + (d > 0.3 ? 1 : 0), 0), deep = Math.max(...s.most);
    console.log(slug.padEnd(14), "steps", steps, "ms/step", ((performance.now() - first) / steps).toFixed(2), "wet", wet, "deepest", deep.toFixed(1), "min", (s.time / 60).toFixed(0), "left", (s.left / 1e6).toFixed(1), "standing", (standing(s) / 1e6).toFixed(1), "sum/poured", ((s.left + standing(s)) / s.poured).toFixed(4));
  }
}
