// Shapes the valley: glacier, lake, dam, gorges, village benches and paths to high ground.
// An invented landscape, not a map of any real valley. Pure, so the water can be tested on it.
import type { Level } from "./levels.ts";

export const NX = 320; // cells along the valley, from the glacier down
export const NZ = 128; // cells across, from the far wall to the near edge
export const DAM = 72; // where the dam stands
export const LAKE_LEVEL = 60;
export const MID = 76; // where the lake and the river lie, across the valley

export type Spot = { x: number; y: number; z: number };
export type Terrain = {
  height: Float32Array;
  /** What covers each cell: see COVER. */
  cover: Uint8Array;
  /** Distance from the middle of the river. */
  river: Float32Array;
  riverZ: (x: number) => number;
  floor: (x: number) => number;
  homes: Spot[];
  safe: Spot[];
};

export const COVER = { rock: 0, ice: 1, moraine: 2, field: 3, road: 4 } as const;

export function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

function makeNoise(seed: number) {
  const next = random(seed);
  const grid = Float32Array.from({ length: 65536 }, next);
  const at = (x: number, z: number) => grid[((x & 255) << 8) | (z & 255)];
  const value = (x: number, z: number) => {
    const [xi, zi] = [Math.floor(x), Math.floor(z)];
    const [fx, fz] = [x - xi, z - zi];
    const [u, v] = [fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)];
    return mix(
      mix(at(xi, zi), at(xi + 1, zi), u),
      mix(at(xi, zi + 1), at(xi + 1, zi + 1), u),
      v,
    );
  };
  /** Sharp mountain ridges, from 0 to 1. */
  const ridge = (x: number, z: number) => {
    let sum = 0;
    let size = 0.5;
    let weight = 1;
    for (let o = 0; o < 5; o++) {
      const n = 1 - Math.abs(value(x + o * 17, z + o * 31) * 2 - 1);
      sum += n * n * size * weight;
      weight = Math.min(n * 1.6, 1);
      size /= 2;
      x *= 2.03;
      z *= 2.03;
    }
    return sum;
  };
  return { value, ridge };
}

export function makeTerrain(level: Level): Terrain {
  const { value, ridge } = makeNoise(level.seed);
  const phase = level.seed * 1.7;
  // The river swings gently, and runs straight through the lake.
  const riverZ = (x: number) =>
    MID +
    smooth(DAM, DAM + 40, x) *
      (9 * Math.sin(x / 26 + phase) + 5 * Math.sin(x / 13 + phase * 2.3)) *
      (1 - 0.3 * smooth(270, 320, x));
  // Village stretches are wide, the stretches between them are gorges.
  const wide = (x: number) => {
    let best = 0;
    for (const v of level.villages) best = Math.max(best, 1 - smooth(9, 21, Math.abs(x - v.x)));
    return best;
  };
  const floor = (x: number) => (x < DAM ? 45 : 45 - (x - DAM) * 0.166 + 1.4 * Math.sin(x / 17 + phase) * smooth(DAM, DAM + 25, x));

  const height = new Float32Array(NX * NZ);
  const cover = new Uint8Array(NX * NZ);
  const river = new Float32Array(NX * NZ);
  for (let x = 0; x < NX; x++) {
    const rz = riverZ(x);
    const base = floor(x);
    const open = wide(x);
    const slope = (riverZ(x + 1) - riverZ(x - 1)) / 2;
    const lean = 1 / Math.hypot(1, slope);
    const flat = mix(4.2, 13, open);
    for (let z = 0; z < NZ; z++) {
      const k = x * NZ + z;
      const d = Math.abs(z - rz) * lean;
      river[k] = d;
      const near = z > rz;
      const steep = mix(1.5, 0.95, open);
      const out = Math.max(d - flat, 0);
      const crags = ridge(x / 46 + 3, z / 46 + phase);
      // The far wall rises into peaks. The near one stays low, so the valley can be seen.
      const peak = near
        ? 8 + 8 * crags + 14 * smooth(120, 60, x)
        : (26 + 74 * crags) * mix(1, 0.72, smooth(120, 320, x));
      let rise = peak * (1 - Math.exp((-out * steep) / (near ? 13 : 24)));
      rise += out > 0 ? (value(x / 5, z / 5) - 0.5) * Math.min(out * 0.35, 3.4) : 0;
      let h = base + rise + Math.min(d, flat) * 0.09 + (value(x / 3, z / 3) - 0.5) * 0.35;
      // River bed.
      h -= 2.1 * (1 - smooth(1.6, 3.6, d));

      if (x < DAM + 26) {
        const plain = h;
        // The lake basin behind its dam.
        const inBasin = Math.hypot((x - 50) / 21, (z - MID) / 19);
        const bowl = 44 + 17 * smooth(0.62, 1.12, inBasin);
        h = mix(Math.min(h, bowl + 40 * Math.max(inBasin - 1.12, 0)), h, smooth(1.15, 1.9, inBasin));
        h = Math.max(h, inBasin > 1.05 ? 58 + 18 * smooth(1.05, 1.6, inBasin) * (near ? 0.5 : 1) : 0);
        // The dam: a curved wall of rubble, or a tongue of ice from the side.
        const bend = DAM - 0.012 * (z - MID) ** 2 * 0.6;
        const wall = Math.exp(-(((x - bend) / 7.5) ** 2));
        const top = 62.6 + (value(x / 4, z / 4) - 0.5) * 2 + 0.16 * Math.abs(z - MID);
        h = mix(h, Math.max(h, top), smooth(0.12, 0.8, wall));
        if (wall > 0.16 && Math.abs(z - MID) < 34) cover[k] = level.dam === "ice" ? COVER.ice : COVER.moraine;
        // The glacier comes down into the lake.
        const tongue = 1 - smooth(13, 21, Math.abs(z - MID - 4 * Math.sin(x / 13)));
        const ice = tongue * smooth(39, 32, x);
        if (ice > 0) {
          const cracks = 1.5 * Math.abs(Math.sin(x * 0.85 + 1.8 * value(x / 7, z / 7) + ((z - MID) / 11) ** 2));
          const surface = 65 + (36 - x) * 0.62 + 5 * (1 - ((z - MID) / 20) ** 2) - cracks;
          h = mix(h, Math.max(surface, 58), ice);
          if (ice > 0.35) cover[k] = COVER.ice;
        }
        h = mix(h, plain, smooth(DAM + 3, DAM + 26, x));
      }
      height[k] = h;
    }
  }

  const at = (x: number, z: number) => height[Math.round(x) * NZ + Math.round(z)];
  const flatten = (cx: number, cz: number, y: number, r: number, use: number) => {
    for (let x = Math.floor(cx - r * 1.7); x <= cx + r * 1.7; x++) {
      for (let z = Math.floor(cz - r * 1.4); z <= cz + r * 1.4; z++) {
        if (x < 1 || z < 1 || x >= NX - 1 || z >= NZ - 1) continue;
        const k = x * NZ + z;
        const away = Math.hypot((x - cx) / 1.35, z - cz);
        const keep = smooth(r, r * 0.62, away) * smooth(3, 5.5, river[k]);
        height[k] = mix(height[k], y + Math.floor(Math.max(river[k] - 4, 0) / 2.4) * 0.28 * (use === COVER.field ? 1 : 0), keep);
        if (keep > 0.55 && cover[k] === COVER.rock) cover[k] = use;
      }
    }
  };
  const homes: Spot[] = [];
  const safe: Spot[] = [];
  for (const v of level.villages) {
    const z = riverZ(v.x) + v.side * 11;
    const y = floor(v.x) + 0.9;
    flatten(v.x, z, y, 10, COVER.field);
    homes.push({ x: v.x, y, z });
    // High ground: a bench on the slope above, across the river for some.
    const bank = v.overBridge ? -v.side : v.side;
    const sx = v.x + (v.overBridge ? 4 : -5);
    const sz = riverZ(sx) + bank * 27;
    const sy = floor(v.x) + 13;
    flatten(sx, sz, sy, 6, COVER.rock);
    safe.push({ x: sx, y: at(sx, sz), z: sz });
  }
  return { height, cover, river, riverZ, floor, homes, safe };
}
