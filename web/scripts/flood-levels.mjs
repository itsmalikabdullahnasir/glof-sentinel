// Makes src/flood/levels.json: where the game puts homes, and how much earth the player gets.
// Then plays every level with four kinds of player. Run: node scripts/flood-levels.mjs [write]
import { readFileSync, writeFileSync } from "node:fs";
const { fillPits, makeSim, shape } = await import("../src/flood/sim.ts");
const { mayBuild, play, total } = await import("../src/flood/rules.ts");
const { readPng } = await import("./flood-try.mjs");
const land = JSON.parse(readFileSync("../data/land/land.json"));
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const only = process.argv[2] === "write" ? null : process.argv.slice(2);
const levels = {};
// From easy to hard. In the other lakes the gorges are too deep for walls of 10 m.
const ORDER = ["passu", "zhagi-chhat", "darkut", "atro-sar", "khukhush", "borith", "karambar", "attabad", "badswat", "chatiboi", "bashkar-gol", "rupal"];
for (const slug of ORDER) {
  const l = land[slug];
  if (only?.length && !only.includes(slug)) continue;
  const { n, up } = readPng(`../data/land/${slug}.png`);
  const s = makeSim(fillPits(up, n), n, (l.km * 1000) / (n - 1));
  const rnd = mulberry([...slug].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) | 0);
  const level = { source: Math.round(l.spot[1] * (n - 1)) * n + Math.round(l.spot[0] * (n - 1)), volume: 6e6, lasts: 1200, earth: 0, hamlets: [] };
  // Which way the water runs where it is deepest.
  const way = new Float32Array(n * n * 2), peak = new Float32Array(n * n);
  play(s, level); // the first run only finds the wet ground
  const most = Float32Array.from(s.most), since = Float32Array.from(s.since);
  const { dryOut } = await import("../src/flood/sim.ts"); const { run, isOver } = await import("../src/flood/rules.ts");
  dryOut(s); while (!isOver(s, level)) { run(s, level); for (let k = 0; k < n * n; k++) if (s.depth[k] > peak[k]) { peak[k] = s.depth[k]; way[2 * k] = s.east[k]; way[2 * k + 1] = s.south[k]; } }
  const far = (a, b) => Math.hypot((a % n) - (b % n), ((a / n) | 0) - ((b / n) | 0));
  const flat = (k) => Math.max(...[1, -1, n, -n].map((d) => Math.abs(s.ground[k + d] - s.ground[k]))) / s.cell;
  const inside = (k) => { const i = k % n, j = (k / n) | 0; return i > 8 && j > 8 && i < n - 9 && j < n - 9; };
  const path = [], beside = [];
  for (let k = 0; k < n * n; k++) {
    if (!inside(k) || far(k, level.source) < 9) continue;
    if (since[k] > 150 && most[k] > 0.6 && most[k] < 5 && flat(k) < 0.22) path.push(k);
    else if (most[k] === 0 && flat(k) < 0.25) { let near = false; for (let d = 1; d <= 3 && !near; d++) for (const m of [k + d, k - d, k + n * d, k - n * d]) if (most[m] > 0.6 && s.ground[k] - s.ground[m] < 14) near = true; if (near) beside.push(k); }
  }
  const pick = (from, count, gap) => { let tries = 4000; const got = level.hamlets.length; while (tries-- && level.hamlets.length < got + count && from.length) { const k = from[(rnd() * from.length) | 0]; if (level.hamlets.every((h) => far(h.at, k) >= gap)) level.hamlets.push({ at: k, homes: 3 + ((rnd() * 8) | 0) }); } };
  pick(path, 4, 13); pick(beside, 2, 9);
  const without = play(s, level), all = total(level);
  const dirOf = (k) => { const v = [way[2 * k], way[2 * k + 1]], size = Math.hypot(...v) || 1; return [v[0] / size, v[1] / size]; };
  const guard = (h, r, turn = 0.35) => { const [x, y] = dirOf(h.at), out = []; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.max(Math.abs(a), Math.abs(b)) === r && (a * x + b * y) / Math.hypot(a, b) < turn) out.push(h.at + b * n + a); return out; };
  const hit = level.hamlets.filter((h) => most[h.at] > 0.3).sort((a, b) => b.homes - a.homes);
  level.earth = hit.length * 7;
  const clear = () => { for (let k = 0; k < n * n; k++) if (s.made[k]) shape(s, k, 0); };
  const build = (cells) => { let left = level.earth; for (const k of cells) if (left > 0 && mayBuild(s, level, k) && shape(s, k, 1)) left--; };
  // Sensible: a bow of wall on the side the water comes from, biggest hamlets first.
  build(hit.flatMap((h) => guard(h, 1))); const sensible = play(s, level); clear();
  // Better: what is left over closes the ring, and only hamlets worth it are guarded.
  const best = Math.max(sensible, ...[0, 1, 2].map((skip) => { clear(); const ring = hit.slice(0, hit.length - skip); build([...ring.flatMap((h) => guard(h, 1)), ...ring.flatMap((h) => [-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1].map((d) => h.at + d))]); return play(s, level); }), ...[0.6, 0.9].map((turn) => { clear(); build(hit.flatMap((h) => guard(h, 1, turn))); return play(s, level); })); clear();
  const wetCells = path.slice(); const luck = []; for (let t = 0; t < 2; t++) { build(Array.from({ length: 200 }, () => wetCells[(rnd() * wetCells.length) | 0])); luck.push(play(s, level)); clear(); }
  level.without = without; levels[slug] = level;
  console.log(slug.padEnd(14), "homes", String(all).padStart(3), "hit", hit.length, "earth", level.earth, "| nothing", without, "random", luck.join("/"), "sensible", sensible, "best tried", best);
}
if (process.argv[2] === "write") writeFileSync("src/flood/levels.json", JSON.stringify(levels) + "\n");
