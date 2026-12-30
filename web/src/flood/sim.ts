/**
 * Water over real ground. No browser, no React, so `npm test` can check it.
 *
 * The flow follows the local inertia solver of the flood model LISFLOOD-FP 8.0
 * (Shaw et al. 2021, equations 18 and 19, https://gmd.copernicus.org/articles/14/3577/2021/).
 * All lengths here are in metres and all times in seconds.
 */
export const WALL = 10; // how high one piece of wall is
export const DIG = 8; // how deep one piece of channel is
const G = 9.81;
const ROUGH = 0.05; // Manning's n, our choice for a stony valley
const COURANT = 0.7;
const DRY = 0.01;

export type Sim = {
  n: number; cell: number;
  /** The ground without pits, then what the player added or took away. */
  ground: Float32Array; made: Int8Array; bed: Float32Array;
  depth: Float32Array; east: Float32Array; south: Float32Array;
  /** The deepest water so far, and when a cell first stood 0.3 m deep (-1: never). */
  most: Float32Array; since: Float32Array;
  time: number; poured: number; left: number;
};

/**
 * Raises pits until each has a way out. The height model has false dams in narrow valleys,
 * and water would wait behind them for ever. (Priority flood, a standard method.)
 */
export function fillPits(up: Float32Array, n: number, slope = 0.03): Float32Array {
  const out = Float32Array.from(up);
  const seen = new Uint8Array(n * n);
  const heap: number[] = [];
  const push = (k: number) => {
    let i = heap.push(k) - 1;
    while (i > 0) {
      const up_ = (i - 1) >> 1;
      if (out[heap[up_]] <= out[k]) break;
      heap[i] = heap[up_];
      i = up_;
    }
    heap[i] = k;
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (!heap.length) return top;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= heap.length) break;
      if (c + 1 < heap.length && out[heap[c + 1]] < out[heap[c]]) c++;
      if (out[heap[c]] >= out[last]) break;
      heap[i] = heap[c];
      i = c;
    }
    heap[i] = last;
    return top;
  };
  for (let i = 0; i < n; i++) for (const k of [i, (n - 1) * n + i, i * n, i * n + n - 1]) if (!seen[k]) { seen[k] = 1; push(k); }
  while (heap.length) {
    const k = pop();
    const i = k % n, j = (k / n) | 0;
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const m = b * n + a;
      if (seen[m]) continue;
      seen[m] = 1;
      out[m] = Math.max(out[m], out[k] + slope);
      push(m);
    }
  }
  return out;
}

export function makeSim(ground: Float32Array, n: number, cell: number): Sim {
  const size = n * n;
  return {
    n, cell, ground, made: new Int8Array(size), bed: Float32Array.from(ground), depth: new Float32Array(size), east: new Float32Array(size), south: new Float32Array(size),
    most: new Float32Array(size), since: new Float32Array(size).fill(-1), time: 0, poured: 0, left: 0,
  };
}

/** Takes the water away and keeps the walls and channels. */
export function dryOut(s: Sim) {
  for (const a of [s.depth, s.east, s.south, s.most]) a.fill(0);
  s.since.fill(-1);
  s.time = s.poured = s.left = 0;
}

/** 1 builds a wall, -1 digs, 0 puts the ground back. The edge of the square stays as it is. */
export function shape(s: Sim, k: number, how: -1 | 0 | 1): boolean {
  const i = k % s.n, j = (k / s.n) | 0;
  if (i < 1 || j < 1 || i > s.n - 2 || j > s.n - 2 || s.made[k] === how) return false;
  s.made[k] = how;
  s.bed[k] = s.ground[k] + (how > 0 ? WALL : how < 0 ? -DIG : 0);
  return true;
}

/** Puts `cubic` metres of water on a cell and its neighbours. */
export function pour(s: Sim, k: number, cubic: number) {
  const each = cubic / (5 * s.cell * s.cell);
  for (const m of [k, k - 1, k + 1, k - s.n, k + s.n]) if (m >= 0 && m < s.depth.length) { s.depth[m] += each; s.poured += each * s.cell * s.cell; }
}

/** The longest step that stays stable for the deepest water there is. */
export function stepTime(s: Sim): number {
  let deep = 0.5;
  for (let k = 0; k < s.depth.length; k++) if (s.depth[k] > deep) deep = s.depth[k];
  return Math.min(4, (COURANT * s.cell) / Math.sqrt(G * deep));
}

export function step(s: Sim, dt: number) {
  const { n, cell, bed, depth, east, south, most, since } = s;
  const flow = (q: number, a: number, b: number) => {
    const top = Math.max(depth[a] + bed[a], depth[b] + bed[b]);
    const h = top - Math.max(bed[a], bed[b]);
    if (h < DRY) return 0;
    const fall = depth[b] + bed[b] - depth[a] - bed[a];
    const next = (q - (G * h * dt * fall) / cell) / (1 + (G * dt * ROUGH * ROUGH * Math.abs(q)) / h ** (7 / 3));
    const fastest = h * Math.sqrt(G * h); // keeps steep ground stable
    return Math.max(-fastest, Math.min(fastest, next));
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const wet = depth[k] > 0;
    east[k] = i < n - 1 && (wet || depth[k + 1] > 0) ? flow(east[k], k, k + 1) : 0;
    south[k] = j < n - 1 && (wet || depth[k + n] > 0) ? flow(south[k], k, k + n) : 0;
  }
  // No cell may give away more water than it has. Dry cells too: old speed could still pull at them.
  const rate = dt / cell;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const w = i ? k - 1 : -1, u = j ? k - n : -1;
    const out = Math.max(0, east[k]) + Math.max(0, south[k]) + (w >= 0 ? Math.max(0, -east[w]) : 0) + (u >= 0 ? Math.max(0, -south[u]) : 0);
    if (out * rate <= depth[k]) continue;
    const share = depth[k] / (out * rate);
    if (east[k] > 0) east[k] *= share;
    if (south[k] > 0) south[k] *= share;
    if (w >= 0 && east[w] < 0) east[w] *= share;
    if (u >= 0 && south[u] < 0) south[u] *= share;
  }
  s.time += dt;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const change = (i ? east[k - 1] : 0) - east[k] + (j ? south[k - n] : 0) - south[k];
    if (change === 0 && depth[k] === 0) continue;
    depth[k] = Math.max(0, depth[k] + change * rate);
    if (i === 0 || j === 0 || i === n - 1 || j === n - 1) { s.left += depth[k] * cell * cell; depth[k] = 0; continue; }
    if (depth[k] > most[k]) most[k] = depth[k];
    if (depth[k] > 0.3 && since[k] < 0) since[k] = s.time;
  }
}

/** Cubic metres of water on the ground now. */
export const standing = (s: Sim) => s.depth.reduce((a, d) => a + d, 0) * s.cell * s.cell;

/** How a lake empties: it rises to the most in a fifth of the time, then fades. Cubic metres per second. */
export function release(volume: number, lasts: number, t: number): number {
  if (t < 0 || t >= lasts) return 0;
  const peak = (2 * volume) / lasts, rise = lasts / 5;
  return t < rise ? (peak * t) / rise : (peak * (lasts - t)) / (lasts - rise);
}
