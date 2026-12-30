import { dryOut, pour, release, shape, type Sim, step, stepTime } from "./sim.ts";

/** Homes stand on real ground, but the game put them there. `at` is a cell of the grid. */
export type Hamlet = { at: number; homes: number };
export type Level = { source: number; volume: number; lasts: number; earth: number; without: number; hamlets: Hamlet[] };
export const FLOODED = 0.3; // metres of water at the door
const LONGEST = 4200; // seconds
const QUIET = 900; // nothing new under water for this long, and the lake is empty: it is over

export const total = (level: Level) => level.hamlets.reduce((a, h) => a + h.homes, 0);
export const wetHamlets = (s: Sim, level: Level) => level.hamlets.map((h) => s.most[h.at] > FLOODED);
export const dryHomes = (s: Sim, level: Level) => level.hamlets.reduce((a, h) => a + (s.most[h.at] > FLOODED ? 0 : h.homes), 0);
export const used = (s: Sim) => s.made.reduce((a: number, m) => a + Math.abs(m), 0);

/** Nobody may build on a home or in the lake. */
export function mayBuild(s: Sim, level: Level, k: number): boolean {
  const near = (m: number, r: number) => Math.max(Math.abs((m % s.n) - (k % s.n)), Math.abs(((m / s.n) | 0) - ((k / s.n) | 0))) <= r;
  return !near(level.source, 3) && !level.hamlets.some((h) => near(h.at, 0));
}

/** One step of the flood. Returns how many seconds passed. */
export function run(s: Sim, level: Level): number {
  const dt = stepTime(s);
  pour(s, level.source, release(level.volume, level.lasts, s.time) * dt);
  step(s, dt);
  return dt;
}
export function isOver(s: Sim, level: Level): boolean {
  if (s.time < level.lasts) return false;
  if (s.time > LONGEST) return true;
  const last = Math.max(level.lasts, ...level.hamlets.map((h) => s.since[h.at]));
  return s.time - last > QUIET;
}
export function play(s: Sim, level: Level): number {
  dryOut(s);
  while (!isOver(s, level)) run(s, level);
  return dryHomes(s, level);
}

/** Three stars for every home, two for most of them, one for more than without you. */
export function stars(dry: number, without: number, all: number): 0 | 1 | 2 | 3 {
  if (dry >= all) return 3;
  const share = (dry - without) / Math.max(1, all - without);
  return share >= 0.6 ? 2 : share > 0 ? 1 : 0;
}
export { shape };
