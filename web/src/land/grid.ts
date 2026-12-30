// The land around one lake as a square of heights. Lengths: the square runs from -1 to 1.
export type Land = {
  km: number; low: number; high: number; level: number | null; date: string; lon: number; lat: number;
  /** Where the lake film's picture lies on the square: left, top, width and height, from 0 to 1. */
  film: [number, number, number, number];
  /** Settlements: name, and position from the west and north edge, from 0 to 1. */
  places: [string, number, number][];
  /** The middle of the lake, from the west and north edge. */
  spot: [number, number];
};
export type Grid = { n: number; up: Float32Array; unit: number };

/** Heights are stored in a picture: metres above the lowest point are (red * 256 + green) / 10. */
export function readHeights(rgba: Uint8ClampedArray, n: number, km: number): Grid {
  const unit = 2 / (km * 1000); // the same scale upwards as sideways, so nothing is exaggerated
  const up = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) up[i] = ((rgba[i * 4] * 256 + rgba[i * 4 + 1]) / 10) * unit;
  return { n, up, unit };
}

export function heightAt({ n, up }: Grid, x: number, z: number): number {
  const a = Math.min(Math.max(((x + 1) / 2) * (n - 1), 0), n - 1.001);
  const b = Math.min(Math.max(((z + 1) / 2) * (n - 1), 0), n - 1.001);
  const [i, j] = [Math.floor(a), Math.floor(b)];
  const [u, v] = [a - i, b - j];
  const k = j * n + i;
  return (up[k] * (1 - u) + up[k + 1] * u) * (1 - v) + (up[k + n] * (1 - u) + up[k + n + 1] * u) * v;
}

/** How much open sky each point sees, from 0 to 1. Valleys come out darker than ridges. */
export function openSky({ n, up }: Grid): Float32Array {
  const out = new Float32Array(n * n);
  const cell = 2 / (n - 1);
  const ways = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);
  const steps = [1, 2, 4, 7, 12, 20, 32];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const here = up[j * n + i];
      let sum = 0;
      for (const [dx, dz] of ways) {
        let steep = 0;
        for (const s of steps) {
          const [a, b] = [Math.round(i + dx * s), Math.round(j + dz * s)];
          if (a < 0 || b < 0 || a >= n || b >= n) break;
          steep = Math.max(steep, (up[b * n + a] - here) / (s * cell));
        }
        sum += 1 - steep / Math.sqrt(1 + steep * steep);
      }
      out[j * n + i] = sum / ways.length;
    }
  }
  return out;
}

/** Where to stand by the lake: low, with a free view of it, and if possible with the highest peak behind it. */
export function standAt(grid: Grid, lake: [number, number, number], peak: [number, number]) {
  const across = Math.atan2(lake[0] - peak[0], lake[2] - peak[1]);
  const lift: [number, number, number] = [lake[0], lake[1] + 0.012, lake[2]];
  for (const pitch of [0.2, 0.28, 0.38, 0.5]) {
    for (let k = 0; k < 24; k++) {
      const yaw = across + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.13;
      const [flat, distance] = [Math.cos(pitch), 0.85];
      const eye: [number, number, number] = [
        lake[0] + Math.sin(yaw) * flat * distance, lake[1] + Math.sin(pitch) * distance, lake[2] + Math.cos(yaw) * flat * distance,
      ];
      const inside = Math.abs(eye[0]) < 1 && Math.abs(eye[2]) < 1;
      if ((!inside || eye[1] > heightAt(grid, eye[0], eye[2]) + 0.13) && !hidden(grid, eye, lift)) return { yaw, pitch, distance };
    }
  }
  return { yaw: across, pitch: 0.7, distance: 1 };
}

/** Where a line of sight from `eye` along `way` first meets the ground, or null. */
export function meet(grid: Grid, eye: [number, number, number], way: [number, number, number]): [number, number] | null {
  let before = 0;
  for (let t = 0.02; t < 9; t += 0.006) {
    const [x, y, z] = [eye[0] + way[0] * t, eye[1] + way[1] * t, eye[2] + way[2] * t];
    if (Math.abs(x) <= 1 && Math.abs(z) <= 1 && y < heightAt(grid, x, z)) {
      let [a, b] = [before, t];
      for (let k = 0; k < 12; k++) {
        const m = (a + b) / 2;
        if (eye[1] + way[1] * m < heightAt(grid, eye[0] + way[0] * m, eye[2] + way[2] * m)) b = m;
        else a = m;
      }
      return [eye[0] + way[0] * b, eye[2] + way[2] * b];
    }
    before = t;
  }
  return null;
}

/** Whether the ground hides `to` from `from`. */
export function hidden(grid: Grid, from: [number, number, number], to: [number, number, number]): boolean {
  for (let k = 1; k < 48; k++) {
    const t = k / 48;
    const [x, y, z] = [0, 1, 2].map((a) => to[a] + (from[a] - to[a]) * t);
    if (Math.abs(x) > 1 || Math.abs(z) > 1) continue;
    if (heightAt(grid, x, z) > y + 0.004) return true;
  }
  return false;
}
