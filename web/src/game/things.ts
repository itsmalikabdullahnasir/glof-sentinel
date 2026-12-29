// Houses, trees, stones, the road and the bridge, as one mesh of coloured triangles.
import type { Level } from "./levels.ts";
import { COVER, DAM, MID, mix, NX, NZ, random, smooth, type Terrain } from "./terrain.ts";

type Colour = [number, number, number];

export class Mesh {
  data: number[] = []; // place (3), normal (3), colour (3), glow (1)

  face(p: number[][], colour: Colour, glow = 0) {
    const [a, b, c] = p;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const s = Math.hypot(...n) || 1;
    for (let i = 1; i < p.length - 1; i++) {
      for (const q of [p[0], p[i], p[i + 1]]) {
        this.data.push(q[0], q[1], q[2], n[0] / s, n[1] / s, n[2] / s, ...colour, glow);
      }
    }
  }

  block(x: number, y: number, z: number, w: number, h: number, d: number, colour: Colour, turn = 0, glow = 0) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (i: number, j: number, k: number) => {
      const [a, b] = [i * w * 0.5, k * d * 0.5];
      return [x + a * c + b * s, y + j * h, z - a * s + b * c];
    };
    const f = (...q: [number, number, number][]) => this.face(q.map((r) => at(...r)), colour, glow);
    f([-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]);
    f([-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1]);
    f([1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1]);
    f([1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1]);
    f([-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1]);
  }

  /** A gem with n sides: tall for a poplar, squat for a stone or a fruit tree. */
  gem(x: number, y: number, z: number, r: number, h: number, waist: number, n: number, colour: Colour, turn = 0) {
    for (let i = 0; i < n; i++) {
      const [a, b] = [turn + (i / n) * Math.PI * 2, turn + ((i + 1) / n) * Math.PI * 2];
      const p = [x + Math.cos(a) * r, y + h * waist, z + Math.sin(a) * r];
      const q = [x + Math.cos(b) * r, y + h * waist, z + Math.sin(b) * r];
      this.face([[x, y + h, z], q, p], colour);
      this.face([[x, y, z], p, q], colour);
    }
  }
}

const shade = (c: Colour, by: number): Colour => [c[0] * by, c[1] * by, c[2] * by];

export const roadZ = (level: Level, land: Terrain, x: number) => {
  // The road keeps to one bank and changes over at the bridge.
  const b = level.bridge;
  const side = !b ? 1 : 1 - 2 * smooth(b.x - 1.5, b.x + 1.5, x);
  return land.riverZ(x) + side * 6.4;
};

export const groundAt = (land: Terrain, x: number, z: number) => {
  const cx = Math.min(Math.max(x, 0), NX - 1.01);
  const cz = Math.min(Math.max(z, 0), NZ - 1.01);
  const [i, j] = [Math.floor(cx), Math.floor(cz)];
  const [u, v] = [cx - i, cz - j];
  const h = land.height;
  const k = i * NZ + j;
  return mix(mix(h[k], h[k + NZ], u), mix(h[k + 1], h[k + NZ + 1], u), v);
};

/** Height of the road: over the river it runs on the bridge. */
export const roadY = (level: Level, land: Terrain, x: number) => {
  const y = groundAt(land, x, roadZ(level, land, x)) + 0.3;
  const b = level.bridge;
  return b && Math.abs(x - b.x) < 3 ? Math.max(y, land.floor(b.x) + 3) : y;
};

export function buildThings(level: Level, land: Terrain): Mesh {
  const mesh = new Mesh();
  const next = random(level.seed * 91);
  const between = (a: number, b: number) => a + next() * (b - a);
  const y = (x: number, z: number) => groundAt(land, x, z);
  const dusk = level.light === "dusk"; // drawn in autumn, when the poplars turn
  const green = !dusk;

  // The road, laid over the ground.
  let before: number[][] | null = null;
  for (let x = DAM + 34; x < NX - 1; x += 1) {
    const b = level.bridge;
    if (b && Math.abs(x - b.x) < 3) {
      before = null;
      continue;
    }
    const z = roadZ(level, land, x);
    const row = [-0.75, 0.75].map((w) => [x, y(x, z + w) + 0.28, z + w]);
    if (before) mesh.face([before[1], row[1], row[0], before[0]], [0.36, 0.35, 0.34]);
    before = row;
  }

  level.villages.forEach((v, i) => {
    const home = land.homes[i];
    const walls: Colour[] = [
      [0.74, 0.66, 0.55],
      [0.62, 0.54, 0.45],
      [0.84, 0.79, 0.7],
      [0.55, 0.5, 0.46],
    ];
    const taken: [number, number][] = [];
    const count = 7 + Math.round(v.people / 26);
    for (let tries = 0, made = 0; made < count && tries < 400; tries++) {
      const x = home.x + between(-10, 10);
      const z = home.z + between(-5, 6) * 1.0;
      if (Math.abs(z - roadZ(level, land, x)) < 2 || Math.abs(z - land.riverZ(x)) < 5.6) continue;
      if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < 2.9)) continue;
      taken.push([x, z]);
      made++;
      const [w, h, d] = [between(1.7, 2.6), between(1.2, 2.1), between(1.6, 2.3)];
      const turn = between(-0.25, 0.25);
      const wall = shade(walls[Math.floor(next() * 4)], between(0.88, 1.08));
      const g = y(x, z) - 0.25;
      mesh.block(x, g, z, w, h, d, wall, turn);
      mesh.block(x, g + h, z, w * 1.12, 0.2, d * 1.12, shade(wall, 0.66), turn); // flat roof
      for (const side of [-1, 1]) {
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        const [a, b] = [side * w * 0.22, d * 0.5];
        mesh.block(x + a * c + b * s, g + h * 0.42, z - a * s + b * c, 0.42, 0.55, 0.1, [0.16, 0.14, 0.12], turn, next() < 0.8 ? 1 : 0);
        mesh.block(x + (w * 0.5) * c + a * s, g + h * 0.42, z - (w * 0.5) * s + a * c, 0.1, 0.55, 0.42, [0.16, 0.14, 0.12], turn, next() < 0.6 ? 0.9 : 0);
      }
    }
    // Poplars in rows and fruit trees between the houses, as in these valleys.
    const poplar: Colour = green ? [0.29, 0.43, 0.2] : [0.78, 0.55, 0.16];
    const fruit: Colour = green ? [0.36, 0.48, 0.22] : [0.8, 0.38, 0.17];
    for (let tries = 0, made = 0; made < 34 && tries < 500; tries++) {
      const row = next() < 0.6;
      const x = home.x + between(-15, 15);
      const z = row ? home.z + v.side * 6.6 + between(-0.5, 0.5) : home.z + between(-5.5, 7);
      const k = Math.round(x) * NZ + Math.round(z);
      if (land.river[k] < 5 || Math.abs(z - roadZ(level, land, x)) < 1.5) continue;
      if (Math.abs(y(x, z) - home.y) > 3 || taken.some(([a, b]) => Math.hypot(a - x, b - z) < 1.9)) continue;
      made++;
      const tone = between(0.78, 1.18);
      if (row || next() < 0.35) mesh.gem(x, y(x, z) - 0.2, z, between(0.5, 0.75), between(4, 6.4), 0.34, 5, shade(poplar, tone), next() * 6);
      else mesh.gem(x, y(x, z) - 0.1, z, between(0.9, 1.3), between(1.7, 2.3), 0.5, 6, shade(fruit, tone), next() * 6);
    }
    if (v.siren) {
      const [x, z] = [home.x + 11, home.z + v.side * 3];
      mesh.block(x, y(x, z), z, 0.35, 7, 0.35, [0.85, 0.85, 0.82]);
      mesh.block(x, y(x, z) + 6.4, z, 2, 1, 1, [0.92, 0.66, 0.16], 0.4, 0.5);
    }
    // A flag and a stone ring where people gather.
    const s = land.safe[i];
    mesh.block(s.x, s.y, s.z, 0.25, 5.4, 0.25, [0.9, 0.9, 0.88]);
    mesh.block(s.x + 1.1, s.y + 3.9, s.z, 2.1, 1.4, 0.12, [0.99, 0.94, 0.82], 0, 0.35);
    for (let a = 0; a < 9; a++) {
      const [x, z] = [s.x + Math.cos(a * 0.7) * 5.4, s.z + Math.sin(a * 0.7) * 3.6];
      mesh.gem(x, y(x, z) - 0.3, z, 0.55, 1.1, 0.5, 5, [0.56, 0.53, 0.5], a);
    }
  });

  // Stones on the dam, along the river and on the glacier.
  for (let i = 0; i < 610; i++) {
    const onDam = i < 260;
    const x = onDam ? DAM + between(-9, 11) : between(DAM + 8, NX - 4);
    const z = onDam ? MID + between(-30, 30) : land.riverZ(x) + (next() < 0.5 ? -1 : 1) * between(3.2, 7.5);
    const k = Math.round(x) * NZ + Math.round(z);
    if (land.cover[k] === COVER.field || land.cover[k] === COVER.ice) continue;
    if (onDam && Math.abs(z - land.riverZ(x)) < 12) continue; // this part gives way
    if (!onDam && Math.abs(z - roadZ(level, land, x)) < 1.6) continue;
    const r = between(0.3, onDam ? 1.35 : 0.85);
    mesh.gem(x, y(x, z) - r * 0.55, z, r, r * 1.7, 0.5, 5, shade([0.5, 0.47, 0.44], between(0.7, 1.15)), next() * 6);
  }
  // Juniper on the slopes.
  for (let i = 0; i < 420; i++) {
    const x = between(DAM + 20, NX - 4);
    const z = between(20, NZ - 3);
    const k = Math.round(x) * NZ + Math.round(z);
    const rise = land.height[k] - land.floor(x);
    if (rise < 5 || rise > 30 || land.cover[k] !== COVER.rock) continue;
    if (land.safe.some((s) => Math.hypot(s.x - x, s.z - z) < 8)) continue;
    mesh.gem(x, y(x, z) - 0.3, z, between(0.5, 1), between(1.2, 2.4), 0.35, 5, shade(dusk ? [0.3, 0.33, 0.2] : [0.24, 0.33, 0.21], between(0.7, 1.2)), next() * 6);
  }
  // The gauge that sends the alarm.
  const [gx, gz] = [DAM + 22, land.riverZ(DAM + 22) + 4.6];
  mesh.block(gx, y(gx, gz), gz, 0.3, 4.4, 0.3, [0.92, 0.92, 0.9]);
  mesh.block(gx, y(gx, gz) + 3.2, gz, 1.5, 1.2, 0.7, [0.95, 0.72, 0.2], 0.3, 0.6);
  return mesh;
}

/** The bridge stands around its own middle, so that it can fall. */
export function buildBridge(level: Level): Mesh {
  const mesh = new Mesh();
  if (!level.bridge) return mesh;
  const wood: Colour = [0.62, 0.47, 0.32];
  const steel: Colour = [0.82, 0.83, 0.8];
  const long = 14;
  mesh.block(0, -0.2, 0, 2.6, 0.4, long, wood);
  for (const s of [-1, 1]) {
    for (const e of [-1, 1]) mesh.block(s * 1.4, -1.5, e * 5.6, 0.45, 6.6, 0.45, steel);
    mesh.block(0, 4.4, s * 5.6, 3.2, 0.45, 0.45, steel);
    for (let i = -10; i <= 10; i++) {
      const z = (i / 10) * 5.4;
      const sag = 0.7 + 3.8 * (i / 10) ** 2;
      mesh.block(s * 1.4, sag, z, 0.16, 0.18, 0.62, [0.9, 0.9, 0.86]);
      if (i % 2 === 0) mesh.block(s * 1.4, 0, z, 0.08, sag, 0.08, steel);
    }
  }
  return mesh;
}

export function buildJeep(): Mesh {
  const mesh = new Mesh();
  mesh.block(0, 0.25, 0, 2.1, 0.7, 1.05, [0.9, 0.42, 0.16]);
  mesh.block(-0.2, 0.95, 0, 1.3, 0.6, 0.95, [0.93, 0.9, 0.82]);
  for (const s of [-1, 1]) {
    mesh.block(1.05, 0.5, s * 0.33, 0.08, 0.26, 0.22, [1, 0.96, 0.8], 0, 1.6);
    for (const e of [-0.65, 0.65]) mesh.block(e, 0, s * 0.5, 0.5, 0.45, 0.16, [0.1, 0.1, 0.1]);
  }
  return mesh;
}
